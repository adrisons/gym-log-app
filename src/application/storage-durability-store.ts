/**
 * The browser's answer to keeping the app's data (spec 019 FR-006), with the
 * same `configure(port)` pattern as the other stores.
 */
import { create } from 'zustand';
import type { StorageDurabilityPort } from './ports/storage-durability';

interface StorageDurabilityState {
  port: StorageDurabilityPort | undefined;
  /** `undefined` until the browser has answered. */
  persisted: boolean | undefined;
  configure: (port: StorageDurabilityPort) => void;
  /** Reads the answer. Never prompts, so it can run at any time. */
  check: () => Promise<void>;
  /** Asks the browser to keep the data. Call it from a tap: some browsers
   * ask the user (`docs/requirements.md` §7.5). */
  request: () => Promise<void>;
}

export const useStorageDurabilityStore = create<StorageDurabilityState>(
  (set, get) => ({
    port: undefined,
    persisted: undefined,
    configure: (port) => set({ port, persisted: undefined }),
    async check() {
      const { port } = get();
      if (port) set({ persisted: await port.isPersisted() });
    },
    async request() {
      const { port } = get();
      if (port) set({ persisted: await port.requestPersistence() });
    },
  }),
);
