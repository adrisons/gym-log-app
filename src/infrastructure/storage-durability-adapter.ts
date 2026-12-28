/** `StorageDurabilityPort` over the browser's `navigator.storage`. */
import type { StorageDurabilityPort } from '@/application/ports/storage-durability';

export class StorageDurabilityAdapter implements StorageDurabilityPort {
  /** `undefined` outside a secure context and in older browsers. */
  constructor(private readonly manager: Partial<StorageManager> | undefined) {}

  isPersisted(): Promise<boolean> {
    return this.#ask(() => this.manager?.persisted?.());
  }

  requestPersistence(): Promise<boolean> {
    return this.#ask(() => this.manager?.persist?.());
  }

  async #ask(call: () => Promise<boolean> | undefined): Promise<boolean> {
    try {
      return (await call()) ?? false;
    } catch (error) {
      console.error('Failed to ask the browser to keep the data', error);
      return false;
    }
  }
}
