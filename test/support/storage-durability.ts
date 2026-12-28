import type { StorageDurabilityPort } from '@/application/ports/storage-durability';

/** A browser that agrees to keep the data only if told to. */
export class InMemoryStorageDurability implements StorageDurabilityPort {
  requests = 0;
  persisted = false;

  constructor(private readonly agrees = true) {}

  isPersisted(): Promise<boolean> {
    return Promise.resolve(this.persisted);
  }

  requestPersistence(): Promise<boolean> {
    this.requests += 1;
    this.persisted = this.agrees;
    return Promise.resolve(this.persisted);
  }
}
