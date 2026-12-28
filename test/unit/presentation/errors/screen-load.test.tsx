import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentType } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { useStorageAccess } from '@/application/storage-access';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { useSettingsStore } from '@/application/settings-store';
import { useLoggingSession } from '@/application/logging/logging-store';
import { StorageError } from '@/application/errors';
import type { ExerciseId, SessionId } from '@/domain/ids';
import type { Session } from '@/domain/session';
import { DiaryScreen } from '@/presentation/diary/diary-screen';
import { SessionDetailScreen } from '@/presentation/diary/session-detail-screen';
import { ExerciseSearchScreen } from '@/presentation/search/exercise-search-screen';
import { ProgressionScreen } from '@/presentation/progression/progression-screen';
import { InsightsScreen } from '@/presentation/insights/insights-screen';
import { ExerciseCatalogueScreen } from '@/presentation/catalogue/exercise-catalogue-screen';
import { SettingsScreen } from '@/presentation/settings/settings-screen';
import { LoggingScreen } from '@/presentation/logging/logging-screen';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import { NotFoundScreen } from '@/presentation/errors/not-found';
import { InMemoryStorage, MemoryDataRouter } from '../../../support';

const FAILED = /couldn’t be loaded/;
const loadUnshowable = () =>
  Promise.resolve(() => {
    throw new Error('no');
  });

/** Storage that refuses every read until `restore()`. */
function brokenStorage(): { storage: InMemoryStorage; restore: () => void } {
  const storage = new InMemoryStorage();
  const refuse = () =>
    Promise.reject(new StorageError('no', undefined, 'permission-lost'));
  const spies = (
    [
      'listSessions',
      'getSession',
      'listExercises',
      'getExercise',
      'getSettings',
      'getDraft',
    ] as const
  ).map((method) => vi.spyOn(storage, method).mockImplementation(refuse));
  return { storage, restore: () => spies.forEach((spy) => spy.mockRestore()) };
}

function open(Screen: ComponentType, storage: InMemoryStorage) {
  useStorageAccess.getState().configure(storage);
  useStorageStatusStore.getState().configure(storage);
  useSettingsStore.getState().configure(storage);
  useLoggingSession.getState().configure(storage);
  render(
    <MemoryDataRouter initialEntries={['/x/some-id']}>
      <Routes>
        {['sessionId', 'exerciseId'].map((param) => (
          <Route key={param} path={`/x/:${param}`} element={<Screen />} />
        ))}
      </Routes>
    </MemoryDataRouter>,
  );
}

const SCREENS: [string, ComponentType][] = [
  ['the diary', DiaryScreen],
  ['a session', SessionDetailScreen],
  ['the search', ExerciseSearchScreen],
  ['the insights', InsightsScreen],
  ['the exercises', ExerciseCatalogueScreen],
  ['the logging form', LoggingScreen],
];

describe('A screen that cannot load (spec 014 FR-001)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    useLoggingSession.setState({ draft: undefined, pendingDraft: undefined });
    useSettingsStore.setState({ loaded: false });
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(SCREENS)(
    'says so on %s, and loads on retry',
    async (_name, Screen) => {
      const { storage, restore } = brokenStorage();
      open(Screen, storage);
      expect(await screen.findByText(FAILED)).toBeInTheDocument();

      restore();
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() =>
        expect(screen.queryByText(FAILED)).not.toBeInTheDocument(),
      );
    },
  );

  it.each(SCREENS)(
    'loads %s by itself once the folder is back',
    async (_name, Screen) => {
      const { storage, restore } = brokenStorage();
      open(Screen, storage);
      await screen.findByText(FAILED);

      restore();
      await act(() => useStorageStatusStore.getState().reconfirm());
      await waitFor(() =>
        expect(screen.queryByText(FAILED)).not.toBeInTheDocument(),
      );
    },
  );

  it('says so on a progression, which needs its own route', async () => {
    const { storage } = brokenStorage();
    useStorageAccess.getState().configure(storage);
    render(
      <MemoryDataRouter initialEntries={['/x/ex-1']}>
        <Routes>
          <Route path="/x/:exerciseId" element={<ProgressionScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
  });

  it('opens Settings with the data tools but no preferences to edit (FR-003)', async () => {
    const { storage, restore } = brokenStorage();
    open(SettingsScreen, storage);
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Data' })).toBeInTheDocument();
    expect(screen.queryByText('Theme')).not.toBeInTheDocument();

    restore();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Theme')).toBeInTheDocument();
  });

  it('does not show old data as if a failed reload had worked', async () => {
    const storage = new InMemoryStorage();
    open(DiaryScreen, storage);
    await screen.findByText(/No sessions logged yet/);
    vi.spyOn(storage, 'listSessions').mockRejectedValueOnce(new Error('no'));

    await act(() => useStorageStatusStore.getState().reconfirm());
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
  });

  it('shows the newest load even if an older one finishes last', async () => {
    const storage = new InMemoryStorage();
    let finishOld: (sessions: Session[]) => void = () => {};
    vi.spyOn(storage, 'listSessions').mockImplementationOnce(
      () => new Promise((resolve) => (finishOld = resolve)),
    );
    open(DiaryScreen, storage);
    const workout = (name: string): Session => ({
      id: name as SessionId,
      dateTime: '2026-01-01T10:00:00.000Z',
      name,
      notes: '',
      blocks: [],
    });
    await storage.saveSession(workout('New'));
    await act(() => useStorageStatusStore.getState().reconfirm());
    await screen.findByText('New');

    await act(() => {
      finishOld([workout('Old')]);
      return Promise.resolve();
    });
    expect(screen.getByText('New')).toBeInTheDocument();
    expect(screen.queryByText('Old')).not.toBeInTheDocument();
  });

  it('says so when what it read can not be shown', async () => {
    function Unshowable() {
      const { failed } = useScreenLoad(loadUnshowable);
      return failed ? <p>It failed</p> : null;
    }
    open(Unshowable, new InMemoryStorage());
    expect(await screen.findByText('It failed')).toBeInTheDocument();
  });

  it('takes the message away once a read works, even over edits', async () => {
    let fails = true;
    const load = () =>
      fails ? Promise.reject(new Error('no')) : Promise.resolve(undefined);
    function Editing() {
      const { failed, retry } = useScreenLoad(load, { keepsEdits: true });
      return failed ? <button onClick={retry}>Retry</button> : <p>Fine</p>;
    }
    open(Editing, new InMemoryStorage());
    const retry = await screen.findByRole('button', { name: 'Retry' });
    fails = false;
    await userEvent.click(retry);
    expect(await screen.findByText('Fine')).toBeInTheDocument();
  });

  it('hides the exercises of before a failed reload', async () => {
    const storage = new InMemoryStorage();
    await storage.saveExercise({
      id: 'ex-1' as ExerciseId,
      canonicalName: 'Row',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    open(ExerciseCatalogueScreen, storage);
    await screen.findByText('Row');
    vi.spyOn(storage, 'listExercises').mockRejectedValueOnce(new Error('no'));

    await act(() => useStorageStatusStore.getState().reconfirm());
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(screen.queryByText('Row')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'New exercise' }),
    ).not.toBeInTheDocument();
  });

  it('says so on the logging form too when it already has a workout', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    vi.spyOn(storage, 'listExercises').mockRejectedValueOnce(new Error('no'));
    open(LoggingScreen, storage);
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(screen.getByText('Block 1')).toBeInTheDocument();
  });

  it('finds a missing workout once the folder that holds it is open', async () => {
    const storage = new InMemoryStorage();
    open(SessionDetailScreen, storage);
    await screen.findByText(/isn’t in your diary/);
    await storage.saveSession({
      id: 'some-id' as never,
      dateTime: '2026-01-01T10:00:00.000Z',
      notes: '',
      blocks: [],
    });

    await act(() => useStorageStatusStore.getState().reconfirm());
    expect(
      await screen.findByRole('button', { name: 'Save session' }),
    ).toBeInTheDocument();
  });

  it('shows what a newly opened folder holds, without leaving the diary', async () => {
    const storage = new InMemoryStorage();
    open(DiaryScreen, storage);
    await screen.findByText(/No sessions logged yet/);
    await storage.saveSession({
      id: 's1' as never,
      dateTime: '2026-01-01T10:00:00.000Z',
      name: 'Push day',
      notes: '',
      blocks: [],
    });

    await act(() => useStorageStatusStore.getState().reconfirm());
    expect(await screen.findByText('Push day')).toBeInTheDocument();
  });
});

describe('Nothing at the address (spec 014 FR-004)', () => {
  it('links a missing session to the diary', async () => {
    open(SessionDetailScreen, new InMemoryStorage());
    expect(await screen.findByText(/isn’t in your diary/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Go to the diary' }),
    ).toHaveAttribute('href', '/diary');
  });

  it('links an unknown address to the diary', () => {
    open(NotFoundScreen, new InMemoryStorage());
    expect(
      screen.getByRole('link', { name: 'Go to the diary' }),
    ).toBeInTheDocument();
  });
});
