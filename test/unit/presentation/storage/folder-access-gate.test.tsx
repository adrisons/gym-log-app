import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FolderAccessGate } from '@/presentation/storage/folder-access-gate';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { StorageError } from '@/application/errors';
import { InMemoryStorage } from '../../../support';
import type { StorageStatus } from '@/application/ports/storage-status';

const lost: Extract<StorageStatus, { kind: 'file-system' }> = {
  kind: 'file-system',
  folderName: 'gym-log-data',
  permission: 'needs-reconfirmation',
};

describe('FolderAccessGate (ADR-0029)', () => {
  let storage: InMemoryStorage;
  const app = vi.fn(() => <p>The app</p>);
  const App = () => app();

  function renderGate() {
    useStorageStatusStore.getState().configure(storage);
    render(
      <FolderAccessGate>
        <App />
      </FolderAccessGate>,
    );
  }

  beforeEach(() => {
    storage = new InMemoryStorage();
    app.mockClear();
    useStorageStatusStore.setState({
      storage: undefined,
      status: undefined,
      loaded: false,
      reconfirming: false,
      reconfirmError: undefined,
    });
  });

  it('opens straight into the app when nothing needs reconfirming', async () => {
    renderGate();
    expect(await screen.findByText('The app')).toBeInTheDocument();
  });

  it('holds the app back until the folder is reconnected', async () => {
    let status = lost;
    storage.getStorageStatus = () => Promise.resolve(status);
    storage.reconfirmFileSystemAccess = () => {
      status = { ...lost, permission: 'granted' };
      return Promise.resolve();
    };
    renderGate();

    const button = await screen.findByRole('button', {
      name: 'Reconnect folder',
    });
    expect(screen.getByText(/gym-log-data/)).toBeInTheDocument();
    expect(app).not.toHaveBeenCalled();

    await userEvent.click(button);
    expect(await screen.findByText('The app')).toBeInTheDocument();
  });

  it('says so and lets the user retry when access is declined', async () => {
    storage.getStorageStatus = () => Promise.resolve(lost);
    storage.reconfirmFileSystemAccess = () =>
      Promise.reject(new StorageError('no', undefined, 'permission-lost'));
    renderGate();

    await userEvent.click(
      await screen.findByRole('button', { name: 'Reconnect folder' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /data is still there/,
    );
    expect(
      screen.getByRole('button', { name: 'Reconnect folder' }),
    ).toBeEnabled();
    expect(app).not.toHaveBeenCalled();
  });

  it('stays open if access is lost later, leaving Settings to reconnect', async () => {
    renderGate();
    await screen.findByText('The app');

    storage.getStorageStatus = () => Promise.resolve(lost);
    await act(() => useStorageStatusStore.getState().load());
    expect(screen.getByText('The app')).toBeInTheDocument();
  });

  it('does not lock the user out when the status cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    storage.getStorageStatus = () => Promise.reject(new Error('boom'));
    renderGate();
    expect(await screen.findByText('The app')).toBeInTheDocument();
  });
});
