import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppShell, LoggingShell } from '@/presentation/app-shell';
import { UnreadableFilesNotice } from '@/presentation/storage/unreadable-files-notice';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { usePwaLifecycleStore } from '@/application/pwa-lifecycle-store';
import { useLoggingSession } from '@/application/logging/logging-store';
import type { SaveFailure } from '@/application/logging/logging-store';
import { addExerciseEntry, createDraft } from '@/application/logging/draft';
import type { ExerciseId } from '@/domain/ids';
import type { StorageStatus } from '@/application/ports/storage-status';
import {
  fileSystemStatus,
  InMemoryPwaLifecycle,
  InMemoryStorage,
} from '../../../support';

let storage: InMemoryStorage;

function setStatus(status: StorageStatus) {
  storage.getStorageStatus = () => Promise.resolve(status);
  useStorageStatusStore.setState({ status });
}

beforeEach(() => {
  storage = new InMemoryStorage();
  usePwaLifecycleStore.getState().configure(new InMemoryPwaLifecycle());
  useStorageStatusStore.getState().configure(storage);
  useStorageStatusStore.setState({
    status: undefined,
    reconfirming: false,
    reconfirmError: undefined,
  });
});

describe.each([
  ['a tab screen', AppShell],
  ['the logging form', LoggingShell],
])('StorageNotice on %s (spec 013 FR-002)', (_name, Shell) => {
  beforeEach(() => {
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/" element={<p>The screen</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
  });

  it('stays quiet when everything is saved', () => {
    act(() => setStatus(fileSystemStatus()));
    expect(screen.getByText('The screen')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('offers to reconnect a folder lost while the app is open', async () => {
    act(() =>
      setStatus(fileSystemStatus({ permission: 'needs-reconfirmation' })),
    );
    expect(
      screen.getByRole('status', { name: 'Folder disconnected' }),
    ).toHaveTextContent('gym-log-data');

    storage.getStorageStatus = () => Promise.resolve(fileSystemStatus());
    await userEvent.click(
      screen.getByRole('button', { name: 'Reconnect folder' }),
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('says that a disconnected folder has changes waiting', () => {
    act(() =>
      setStatus(
        fileSystemStatus({
          permission: 'needs-reconfirmation',
          unsavedChanges: true,
        }),
      ),
    );
    expect(
      screen.getByRole('status', { name: 'Folder disconnected' }),
    ).toHaveTextContent('will be lost if you close the app');
  });

  it('says that changes are not saved yet, and offers a folder', async () => {
    act(() =>
      setStatus(
        fileSystemStatus({ folderName: undefined, unsavedChanges: true }),
      ),
    );
    expect(
      screen.getByRole('status', { name: 'Not saved yet' }),
    ).toHaveTextContent('will be lost if you close the app');

    storage.reconfirmFileSystemAccess = vi.fn(() =>
      Promise.reject(new Error('cancelled')),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Choose folder' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'still aren’t saved',
    );
  });
});

describe('A failed save, away from the logging form (spec 013 FR-002)', () => {
  function openDiary(action: SaveFailure['action']) {
    useLoggingSession.setState({
      saveFailure: { action, outOfSpace: false },
    });
    render(
      <MemoryRouter>
        <AppShell />
      </MemoryRouter>,
    );
  }
  afterEach(() => useLoggingSession.setState({ saveFailure: undefined }));

  it.each([
    ['change', 'Try again'],
    ['workout', 'Save for later'],
  ] as const)(
    'keeps a failed %s in sight until saved',
    async (action, label) => {
      const draft = { ...createDraft('2026-01-01T10:00:00.000Z'), id: 'mine' };
      useLoggingSession.getState().configure(storage);
      useLoggingSession.setState({
        draft: addExerciseEntry(draft, 'ex-1' as ExerciseId),
        pendingDraft: undefined,
      });
      openDiary(action);
      await userEvent.click(screen.getByRole('button', { name: label }));
      await waitFor(() =>
        expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
      );
      expect((await storage.getDraft())?.id).toBe('mine');
    },
  );

  it('says nothing about a failure that loses nothing', () => {
    openDiary('discard');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('UnreadableFilesNotice (spec 013 FR-007)', () => {
  it('names the files, and comes back only for a new one', async () => {
    setStatus(fileSystemStatus({ unreadableFiles: ['sessions/a.json'] }));
    render(<UnreadableFilesNotice />);
    expect(screen.getByRole('status')).toHaveTextContent('sessions/a.json');

    await userEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    act(() =>
      setStatus(
        fileSystemStatus({
          unreadableFiles: ['1.json', '2.json', '3.json', '4.json', '5.json'],
        }),
      ),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      /5 files.*1\.json, 2\.json, 3\.json and 2 more/,
    );
  });

  it('names every file when asked', async () => {
    setStatus(
      fileSystemStatus({
        unreadableFiles: ['1.json', '2.json', '3.json', '4.json'],
      }),
    );
    render(<UnreadableFilesNotice />);
    expect(screen.getByRole('status')).not.toHaveTextContent('4.json');
    await userEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getByRole('status')).toHaveTextContent('4.json');
  });
});
