import { describe, expect, it, vi } from 'vitest';
import { StorageDurabilityAdapter } from '@/infrastructure/storage-durability-adapter';

describe('StorageDurabilityAdapter (spec 019 FR-006)', () => {
  it('passes on what the browser says', async () => {
    const adapter = new StorageDurabilityAdapter({
      persisted: () => Promise.resolve(false),
      persist: () => Promise.resolve(true),
    });
    await expect(adapter.isPersisted()).resolves.toBe(false);
    await expect(adapter.requestPersistence()).resolves.toBe(true);
  });

  it('asks the browser within the call, so a tap still counts', () => {
    const persist = vi.fn(() => Promise.resolve(true));
    void new StorageDurabilityAdapter({ persist }).requestPersistence();
    expect(persist).toHaveBeenCalledOnce();
  });

  it('counts a browser that cannot be asked as not agreeing', async () => {
    for (const manager of [undefined, {}]) {
      const adapter = new StorageDurabilityAdapter(manager);
      await expect(adapter.isPersisted()).resolves.toBe(false);
      await expect(adapter.requestPersistence()).resolves.toBe(false);
    }
  });

  it('never rejects when the browser fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const adapter = new StorageDurabilityAdapter({
      persist: () => Promise.reject(new Error('nope')),
    });
    await expect(adapter.requestPersistence()).resolves.toBe(false);
    vi.restoreAllMocks();
  });
});
