/**
 * The storage-status view-model store (spec 009 FR-006-009/FR-017) —
 * Zustand, `configure(storage)` pattern mirroring `settings-store.ts`. From
 * `configure` on it follows the storage by itself, so every screen can say
 * when data isn't safe (spec 014 FR-002).
 */
import { create } from 'zustand';
import type { StoragePort } from './ports/storage-port';
import type { StorageStatus } from './ports/storage-status';

interface StorageStatusState {
  storage: StoragePort | undefined;
  status: StorageStatus | undefined;
  loaded: boolean;
  reconfirming: boolean;
  reconfirmError: string | undefined;
  /** How many times access was given in this visit. A screen that couldn't
   * load retries when it goes up. */
  timesReconnected: number;
  configure: (storage: StoragePort) => void;
  load: () => Promise<void>;
  /** Opens the folder again, or asks for one if none was chosen. Call it
   * from a tap. */
  reconfirm: () => Promise<void>;
}

const NO_FILES: readonly string[] = [];

export function useUnreadableFiles(): readonly string[] {
  return useStorageStatusStore((s) =>
    s.status?.kind === 'file-system' ? s.status.unreadableFiles : NO_FILES,
  );
}

export const useStorageStatusStore = create<StorageStatusState>((set, get) => {
  let stopFollowing: (() => void) | undefined;

  return {
    storage: undefined,
    status: undefined,
    loaded: false,
    reconfirming: false,
    reconfirmError: undefined,
    timesReconnected: 0,
    configure: (storage) => {
      stopFollowing?.();
      stopFollowing = storage.onStorageStatusChange(() => {
        get()
          .load()
          .catch((error: unknown) => {
            console.error('Failed to read the storage status', error);
          });
      });
      set({ storage });
    },
    async load() {
      const { storage } = get();
      if (!storage) return;
      const status = await storage.getStorageStatus();
      set({ status, loaded: true });
    },
    async reconfirm() {
      const { storage } = get();
      if (!storage) return;
      set({ reconfirming: true, reconfirmError: undefined });
      try {
        await storage.reconfirmFileSystemAccess();
        const status = await storage.getStorageStatus();
        set((state) => ({
          status,
          reconfirming: false,
          timesReconnected: state.timesReconnected + 1,
        }));
      } catch (error: unknown) {
        set({
          reconfirming: false,
          reconfirmError:
            error instanceof Error
              ? error.message
              : 'Could not reconfirm access — try again.',
        });
      }
    },
  };
});
