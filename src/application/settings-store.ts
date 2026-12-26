/**
 * The Settings view-model store (spec 006 FR-001/002) — Zustand,
 * `configure(storage)` pattern mirroring `logging/logging-store.ts`.
 * Always exposes a fully-defaulted `Settings` (via `withSettingsDefaults`
 * over the port's raw, possibly-`undefined` `getSettings()`) so every
 * consumer (Settings screen sections, `insights-screen.tsx`'s
 * `firstDayOfWeek` read) never null-checks it — only this store's one
 * `load()` call site does.
 */
import { willFinishLater } from '@/application/errors';
import { create } from 'zustand';
import type { StoragePort } from './ports/storage-port';
import {
  withSettingsDefaults,
  DEFAULT_SETTINGS,
  type Settings,
} from './ports/settings';

// Re-exported so `presentation/` call sites that need `withSettingsDefaults`
// (e.g. `insights-screen.tsx`'s FR-018 read) can get it from this
// `application`-layer module — `presentation` may import `application`,
// but not `application-ports` directly (`docs/architecture.md`'s
// forbidden-edge table).
export { withSettingsDefaults };

interface SettingsState {
  storage: StoragePort | undefined;
  settings: Settings;
  loaded: boolean;
  /** A change isn't stored yet: reloading the app would lose it. */
  unsaved: boolean;
  saveFailed: boolean;
  configure: (storage: StoragePort) => void;
  /** A change that isn't stored yet stays. */
  load: () => Promise<void>;
  /** Runs a change that replaces the stored preferences on purpose, once the
   * saves before it have ended. What wasn't stored by then is forgotten.
   * Call `load` afterwards. */
  replaceStored: (change: () => Promise<void>) => Promise<void>;
  /** Merges `patch` into the current Settings and persists immediately —
   * FR-002, no Save button. */
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  // Chains every persisted write onto one queue, mirroring
  // `session-detail-screen.tsx`'s `saveQueueRef`:
  // every call site fires `updateSettings` with `void`, so two edits close
  // together (e.g. two quick-increment fields) could otherwise have their
  // `saveSettings` calls resolve out of order and persist the *older*
  // snapshot last, clobbering the newer one the UI already shows. The
  // rejection handler is attached synchronously in the same expression that replaces the
  // ref, so a rejected attempt never permanently short-circuits every
  // later save chained onto it, and is never left unobserved (only
  // reachable via `void updateSettings(...)`, so nothing else would ever
  // await it) — `saveFailed` tells the screen (spec 014 FR-002).
  let saveQueue: Promise<void> = Promise.resolve();

  // Tells a read that something newer has been loaded or chosen since.
  let version = 0;
  let changes = 0;
  let replacements = 0;

  return {
    storage: undefined,
    settings: DEFAULT_SETTINGS,
    loaded: false,
    unsaved: false,
    saveFailed: false,
    configure: (storage) => set({ storage }),
    async load() {
      const { storage } = get();
      if (!storage) return;
      const started = ++version;
      const stored = await storage.getSettings();
      if (started !== version) return;
      if (get().unsaved) return;
      set({
        settings: withSettingsDefaults(stored),
        loaded: true,
        unsaved: false,
        saveFailed: false,
      });
    },
    async replaceStored(change) {
      const forget = () => {
        replacements++;
        set({ unsaved: false, saveFailed: false });
      };
      const attempt = saveQueue.then(change).then(forget, (error: unknown) => {
        if (willFinishLater(error)) forget();
        throw error;
      });
      saveQueue = attempt.catch(() => {}); // The caller gets the error.
      await attempt;
    },
    async updateSettings(patch) {
      const { storage, settings } = get();
      if (!storage) return;
      const next = withSettingsDefaults({ ...settings, ...patch });
      version++;
      const change = ++changes;
      set({ settings: next, loaded: true, unsaved: true, saveFailed: false });
      const started = replacements;
      const attempt = saveQueue.then(async () => {
        // What it would save was replaced while it waited.
        if (started === replacements) await storage.saveSettings(next);
      });
      saveQueue = attempt.then(
        () => {
          if (change === changes) set({ unsaved: false });
        },
        (error: unknown) => {
          console.error('Failed to save settings', error);
          if (change === changes) set({ saveFailed: true });
        },
      );
      await saveQueue;
    },
  };
});
