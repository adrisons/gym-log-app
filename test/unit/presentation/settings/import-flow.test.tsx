import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileTooLargeError } from '@/application/errors';
import type { LoggingDraft } from '@/application/ports/storage-port';
import { useLoggingSession } from '@/application/logging/logging-store';
import { useStorageDurabilityStore } from '@/application/storage-durability-store';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { ImportFlow } from '@/presentation/settings/import-flow';
import { useStorageAccess } from '@/application/storage-access';
import { useFileExchangeAccess } from '@/application/file-exchange-access';
import { buildExportFile } from '@/application/data-transfer/export-file';
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId } from '@/domain/ids';
import { StorageError } from '@/application/errors';
import {
  InMemoryStorage,
  InMemoryFileExchange,
  InMemoryStorageDurability,
} from '../../../support';

function makeExercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: 'ex-1' as ExerciseId,
    canonicalName: 'Back squat',
    aliases: [],
    defaultLoadType: 'weight',
    defaultVolumeKind: 'reps',
    trackEffort: false,
    unilateral: false,
    discipline: 'Strength',
    ...overrides,
  };
}

describe('ImportFlow (spec 006 FR-010/011)', () => {
  let storage: InMemoryStorage;
  let fileExchange: InMemoryFileExchange;

  beforeEach(() => {
    storage = new InMemoryStorage();
    fileExchange = new InMemoryFileExchange();
    useStorageAccess.getState().configure(storage);
    useFileExchangeAccess.getState().configure(fileExchange);
  });

  it('asks the browser to keep the data only when the import is confirmed (spec 019 FR-006)', async () => {
    const durability = new InMemoryStorageDurability();
    useStorageDurabilityStore.getState().configure(durability);
    fileExchange.setNextPick({
      name: 'export.json',
      content: JSON.stringify(
        buildExportFile({
          sessions: [],
          exercises: [makeExercise()],
          settings: undefined,
          loggingDraft: undefined,
        }),
      ),
    });
    render(<ImportFlow onImported={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    const confirm = await screen.findByRole('button', {
      name: 'Confirm import',
    });
    expect(durability.requests).toBe(0);

    await userEvent.click(confirm);
    expect(durability.requests).toBe(1);
  });

  it('shows a rejection message and no preview for an invalid file', async () => {
    fileExchange.setNextPick({ name: 'bad.json', content: '{not json' });
    const user = userEvent.setup();
    render(<ImportFlow onImported={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Import data' }));

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.queryByText(/to add/)).not.toBeInTheDocument();
  });

  it('says the limit when the file is too big (spec 014 FR-008)', async () => {
    fileExchange.pickFile = () => Promise.reject(new FileTooLargeError());
    render(<ImportFlow onImported={vi.fn()} />);

    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('over 50 MB');
  });

  it('shows accurate add/replace counts for a valid file, calls importBulk only on Confirm, and calls onImported once landed', async () => {
    const exercise = makeExercise();
    const file = buildExportFile({
      sessions: [],
      exercises: [exercise],
      settings: undefined,
      loggingDraft: undefined,
    });
    fileExchange.setNextPick({
      name: 'export.json',
      content: JSON.stringify(file),
    });
    const onImported = vi.fn();
    const user = userEvent.setup();
    render(<ImportFlow onImported={onImported} />);

    await user.click(screen.getByRole('button', { name: 'Import data' }));

    await waitFor(() =>
      expect(screen.getByText(/Exercises: 1 to add/)).toBeInTheDocument(),
    );
    expect(await storage.listExercises()).toEqual([]);
    expect(onImported).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Confirm import' }));

    await waitFor(async () => {
      expect(await storage.listExercises()).toEqual([exercise]);
    });
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
  });

  it('Cancel writes nothing and never calls onImported', async () => {
    const file = buildExportFile({
      sessions: [],
      exercises: [makeExercise()],
      settings: undefined,
      loggingDraft: undefined,
    });
    fileExchange.setNextPick({
      name: 'export.json',
      content: JSON.stringify(file),
    });
    const onImported = vi.fn();
    const user = userEvent.setup();
    render(<ImportFlow onImported={onImported} />);

    await user.click(screen.getByRole('button', { name: 'Import data' }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Cancel' }),
      ).toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(await storage.listExercises()).toEqual([]);
    expect(
      screen.queryByRole('button', { name: 'Confirm import' }),
    ).not.toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
  });

  describe('exercises with the same name (spec 020 FR-005)', () => {
    const local = (id: string, canonicalName: string) =>
      makeExercise({ id: id as ExerciseId, canonicalName });
    const draftNaming = (exerciseId: string): LoggingDraft => ({
      id: 'draft',
      dateTime: '2026-09-11T09:00:00.000Z',
      lastEditedAt: '2026-09-11T09:00:00.000Z',
      notes: '',
      blocks: [
        {
          id: 'b',
          type: 'straightSets',
          exercises: [
            {
              id: 'e',
              exerciseId: exerciseId as ExerciseId,
              notes: '',
              sets: [],
            },
          ],
        },
      ],
    });
    const catalogueIds = async () =>
      (await storage.listExercises()).map(({ id }) => id).sort();

    beforeEach(async () => {
      useLoggingSession.getState().configure(storage);
      useLoggingSession.setState({ draft: undefined, pendingDraft: undefined });
      await storage.saveExercise(local('squat-here', 'Back Squat'));
      await storage.saveExercise(local('bench-here', 'Bench Press'));
      await storage.saveDraft(draftNaming('bench-here'));
      const file = buildExportFile({
        sessions: [],
        exercises: [
          local('squat', 'Back squat'),
          local('bench', 'Bench press'),
        ],
        settings: undefined,
        loggingDraft: undefined,
      });
      fileExchange.setNextPick({
        name: 'export.json',
        content: JSON.stringify(file),
      });
      render(<ImportFlow onImported={vi.fn()} />);
      await userEvent.click(
        screen.getByRole('button', { name: 'Import data' }),
      );
      await screen.findByText(/1 exercise you haven’t used here/);
      expect(screen.getByText(/Already used here/)).toHaveTextContent(
        'Bench press',
      );
    });

    const confirm = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: 'Confirm import' }),
      );
      await screen.findByText('Import complete.');
    };

    it('replaces the unused one, and keeps both of the used one unless asked', async () => {
      expect(screen.getByRole('checkbox')).not.toBeChecked();
      await confirm();
      expect(await catalogueIds()).toEqual(['bench', 'bench-here', 'squat']);
      expect(await storage.getDraft()).toEqual(draftNaming('bench-here'));
    });

    it('merges the used one when asked, also in a form not saved yet', async () => {
      useLoggingSession.setState({ draft: draftNaming('bench-here') });
      await userEvent.click(screen.getByRole('checkbox'));
      await confirm();
      expect(await catalogueIds()).toEqual(['bench', 'squat']);
      expect(await storage.getDraft()).toEqual(draftNaming('bench'));
      expect(useLoggingSession.getState().draft).toEqual(draftNaming('bench'));
    });
  });

  it('a cancelled file pick (undefined) is a no-op', async () => {
    fileExchange.setNextPick(undefined);
    const user = userEvent.setup();
    render(<ImportFlow onImported={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Import data' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/to add/)).not.toBeInTheDocument();
  });

  it('a picker failure surfaces as an error instead of an unhandled rejection', async () => {
    vi.spyOn(fileExchange, 'pickFile').mockRejectedValue(
      new Error('Could not open the file picker.'),
    );
    const user = userEvent.setup();
    render(<ImportFlow onImported={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Import data' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Could not open the file picker.',
      ),
    );
  });

  it('a rejected commit surfaces the StorageError message instead of leaving the flow stuck on "Importing…"', async () => {
    const file = buildExportFile({
      sessions: [],
      exercises: [makeExercise()],
      settings: undefined,
      loggingDraft: undefined,
    });
    fileExchange.setNextPick({
      name: 'export.json',
      content: JSON.stringify(file),
    });
    vi.spyOn(storage, 'importBulk').mockRejectedValue(
      new StorageError(
        'There is no space left on this device. Free some up and try again.',
      ),
    );
    const onImported = vi.fn();
    const user = userEvent.setup();
    render(<ImportFlow onImported={onImported} />);

    await user.click(screen.getByRole('button', { name: 'Import data' }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Confirm import' }),
      ).toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: 'Confirm import' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'There is no space left on this device. Free some up and try again.',
      ),
    );
    expect(screen.queryByText('Importing…')).not.toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
  });

  it('reads everything again after an import that will finish later (spec 014)', async () => {
    const file = buildExportFile({
      sessions: [],
      exercises: [makeExercise()],
      settings: undefined,
      loggingDraft: undefined,
    });
    fileExchange.setNextPick({
      name: 'export.json',
      content: JSON.stringify(file),
    });
    const error = new StorageError('no');
    error.finishesLater = true;
    vi.spyOn(storage, 'importBulk').mockRejectedValue(error);
    const onImported = vi.fn();
    const user = userEvent.setup();
    render(<ImportFlow onImported={onImported} />);

    await user.click(screen.getByRole('button', { name: 'Import data' }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Confirm import' }),
      ).toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: 'Confirm import' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'It will as soon as your folder can be used again.',
      ),
    );
    expect(screen.queryByText('Importing…')).not.toBeInTheDocument();
    expect(onImported).toHaveBeenCalledOnce();
  });

  it('forgets a draft that failed to save when the file brings another (spec 014)', async () => {
    const draft = {
      id: 'imported',
      dateTime: '2026-09-10T00:00:00.000Z',
      notes: 'from the file',
      blocks: [],
      updatedAt: '2026-09-10T00:00:00.000Z',
    } as unknown as LoggingDraft;
    fileExchange.setNextPick({
      name: 'export.json',
      content: JSON.stringify(
        buildExportFile({
          sessions: [],
          exercises: [],
          settings: undefined,
          loggingDraft: draft,
        }),
      ),
    });
    useLoggingSession.getState().configure(storage);
    useLoggingSession.setState({
      draft: { ...draft, id: 'older' } as unknown as LoggingDraft,
      saveFailure: { action: 'change', outOfSpace: false },
    });
    render(<ImportFlow onImported={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Confirm import' }),
    );
    await waitFor(() =>
      expect(useLoggingSession.getState().saveFailure).toBeUndefined(),
    );
    expect(useLoggingSession.getState().draft).toBeUndefined();
    expect((await storage.getDraft())?.notes).toBe('from the file');
  });

  it('asks for the file again if a folder is opened over the preview (spec 014 FR-008)', async () => {
    fileExchange.setNextPick({
      name: 'export.json',
      content: JSON.stringify(
        buildExportFile({
          sessions: [],
          exercises: [makeExercise()],
          settings: undefined,
          loggingDraft: undefined,
        }),
      ),
    });
    render(<ImportFlow onImported={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    await screen.findByRole('button', { name: 'Confirm import' });
    act(() =>
      useStorageStatusStore.setState((state) => ({
        timesReconnected: state.timesReconnected + 1,
      })),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Choose the file again/,
    );
    expect(
      screen.queryByRole('button', { name: 'Confirm import' }),
    ).not.toBeInTheDocument();
  });

  it('asks for the file again if a folder is opened while it is read (spec 014 FR-008)', async () => {
    fileExchange.setNextPick({
      name: 'export.json',
      content: JSON.stringify(
        buildExportFile({
          sessions: [],
          exercises: [makeExercise()],
          settings: undefined,
          loggingDraft: undefined,
        }),
      ),
    });
    vi.spyOn(storage, 'listExercises').mockImplementationOnce(() => {
      useStorageStatusStore.setState((state) => ({
        timesReconnected: state.timesReconnected + 1,
      }));
      return Promise.resolve([]);
    });
    render(<ImportFlow onImported={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Choose the file again/,
    );
    expect(
      screen.queryByRole('button', { name: 'Confirm import' }),
    ).not.toBeInTheDocument();
  });
});
