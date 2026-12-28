import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useStorageDurabilityStore } from '@/application/storage-durability-store';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { StorageStatusSection } from '@/presentation/settings/storage-status-section';
import { InMemoryStorage, InMemoryStorageDurability } from '../../../support';

describe('what Settings says about keeping the data (spec 019 US3)', () => {
  let durability: InMemoryStorageDurability;

  beforeEach(() => {
    durability = new InMemoryStorageDurability();
    useStorageDurabilityStore.getState().configure(durability);
    useStorageStatusStore.getState().configure(new InMemoryStorage());
    useStorageStatusStore.setState({
      status: { kind: 'indexed-db' },
      loaded: true,
    });
  });

  it('says the browser may delete it, without asking the browser', async () => {
    useStorageStatusStore.setState({ load: () => Promise.resolve() });
    render(<StorageStatusSection />);
    expect(
      await screen.findByText(/may delete it when space runs low/),
    ).toBeInTheDocument();
    expect(durability.requests).toBe(0);
  });

  it('says the browser agreed to keep it', async () => {
    durability.persisted = true;
    useStorageStatusStore.setState({ load: () => Promise.resolve() });
    render(<StorageStatusSection />);
    expect(
      await screen.findByText(/has agreed to keep it/),
    ).toBeInTheDocument();
  });

  it('says nothing about data in a folder', async () => {
    useStorageStatusStore.setState({
      load: () => Promise.resolve(),
      status: {
        kind: 'file-system',
        folderName: 'gym',
        permission: 'granted',
        unsavedChanges: false,
        unreadableFiles: [],
      },
    });
    render(<StorageStatusSection />);
    await screen.findByText(/stored in the folder/);
    expect(screen.queryByText(/browser/)).not.toBeInTheDocument();
  });
});
