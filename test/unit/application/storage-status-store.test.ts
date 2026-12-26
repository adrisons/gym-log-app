import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { fileSystemStatus, InMemoryStorage } from '../../support';

describe('storage-status-store (spec 009 FR-006-009/FR-017)', () => {
  let storage: InMemoryStorage;

  beforeEach(() => {
    storage = new InMemoryStorage();
    useStorageStatusStore.setState({
      storage: undefined,
      status: undefined,
      loaded: false,
      reconfirming: false,
      reconfirmError: undefined,
    });
  });

  it('load() reads getStorageStatus() from the configured StoragePort', async () => {
    useStorageStatusStore.getState().configure(storage);

    await useStorageStatusStore.getState().load();

    expect(useStorageStatusStore.getState().status).toEqual({
      kind: 'indexed-db',
    });
    expect(useStorageStatusStore.getState().loaded).toBe(true);
  });

  it('reconfirm() calls reconfirmFileSystemAccess() then refreshes status', async () => {
    useStorageStatusStore.getState().configure(storage);
    await useStorageStatusStore.getState().load();

    await useStorageStatusStore.getState().reconfirm();

    expect(useStorageStatusStore.getState().reconfirming).toBe(false);
    expect(useStorageStatusStore.getState().reconfirmError).toBeUndefined();
    expect(useStorageStatusStore.getState().status).toEqual({
      kind: 'indexed-db',
    });
  });

  it('reconfirm() records a message on failure without throwing', async () => {
    storage.reconfirmFileSystemAccess = () =>
      Promise.reject(new Error('access denied'));
    useStorageStatusStore.getState().configure(storage);

    await useStorageStatusStore.getState().reconfirm();

    expect(useStorageStatusStore.getState().reconfirming).toBe(false);
    expect(useStorageStatusStore.getState().reconfirmError).toBe(
      'access denied',
    );
  });

  it('follows the storage from the moment it is configured (spec 014 FR-002)', async () => {
    let announce = () => {};
    storage.onStorageStatusChange = (listener: () => void) => {
      announce = listener;
      return () => undefined;
    };
    storage.getStorageStatus = () =>
      Promise.resolve(fileSystemStatus({ unsavedChanges: true }));
    useStorageStatusStore.getState().configure(storage);

    announce();
    await vi.waitFor(() =>
      expect(useStorageStatusStore.getState().status).toMatchObject({
        unsavedChanges: true,
      }),
    );
  });

  it('counts each time the folder is opened, not the declined ones (spec 014 FR-001)', async () => {
    useStorageStatusStore.setState({ timesReconnected: 0 });
    useStorageStatusStore.getState().configure(storage);
    await useStorageStatusStore.getState().reconfirm();
    storage.reconfirmFileSystemAccess = () => Promise.reject(new Error('no'));
    await useStorageStatusStore.getState().reconfirm();

    expect(useStorageStatusStore.getState().timesReconnected).toBe(1);
  });

  it('counts a folder chosen by a save, once (spec 014 FR-012)', async () => {
    const { load, configure } = useStorageStatusStore.getState();
    let status = fileSystemStatus({ folderName: undefined });
    storage.getStorageStatus = () => Promise.resolve(status);
    configure(storage);
    useStorageStatusStore.setState({ status: undefined, timesReconnected: 0 });
    await load();
    status = fileSystemStatus({ folderName: 'Gym' });
    await load();
    await load();
    expect(useStorageStatusStore.getState().timesReconnected).toBe(1);
  });

  it('counts a folder opened by a reconnection that failed afterwards, once (spec 014 FR-012)', async () => {
    const { load, configure, reconfirm } = useStorageStatusStore.getState();
    let status = fileSystemStatus({ folderName: undefined });
    storage.getStorageStatus = () => Promise.resolve(status);
    configure(storage);
    let fails = true;
    storage.reconfirmFileSystemAccess = async () => {
      status = fileSystemStatus({ folderName: 'Gym' });
      await load();
      if (fails) throw new Error('no space');
    };
    for (fails of [true, false]) {
      status = fileSystemStatus({ folderName: undefined });
      useStorageStatusStore.setState({ status, timesReconnected: 0 });
      await reconfirm();
      expect(useStorageStatusStore.getState().timesReconnected).toBe(1);
    }
  });
});
