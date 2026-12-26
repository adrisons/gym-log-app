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
  /** Changes only the preferences in `patch` and persists immediately —
   * FR-002, no Save button. */
  updateSettings: (patch: SettingsPatch) => Promise<void>;
}

type SettingsPatch = Partial<Omit<Settings, 'quickIncrements'>> & {
  quickIncrements?: Partial<Settings['quickIncrements']>;
};

function withPatch(settings: Settings, patch: SettingsPatch): Settings {
  return {
    ...settings,
    ...patch,
    quickIncrements: { ...settings.quickIncrements, ...patch.quickIncrements },
  };
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  // One save at a time, in order: every call site fires `updateSettings` with
  // `void`. It never rejects, so a failure doesn't stop the saves behind it;
  // `saveFailed` tells the screen (spec 014 FR-002).
  let saveQueue: Promise<void> = Promise.resolve();

  // Changes not stored yet, oldest first. Each save puts them on what is
  // stored at that moment, never on what the screen read earlier: the folder
  // may have been chosen since (spec 014 FR-012).
  let pending: SettingsPatch[] = [];

  // Tells a read that something newer has been read or stored since.
  let version = 0;

  const withPending = (stored: Settings | undefined): Settings =>
    pending.reduce(withPatch, withSettingsDefaults(stored));

  const show = (stored: Settings | undefined) => {
    version++;
    set({ settings: withPending(stored), loaded: true });
  };

  /** Saves `last` and the ones before it that failed. A newer one waits for
   * its turn: a replacement may come first. */
  const saveUpTo = async (
    last: SettingsPatch,
    storage: StoragePort,
  ): Promise<void> => {
    const saving = pending.slice(0, pending.indexOf(last) + 1);
    if (saving.length === 0) return; // Replaced while it waited.
    const value = saving.reduce(
      withPatch,
      withSettingsDefaults(await storage.getSettings()),
    );
    await storage.saveSettings(value);
    pending = pending.filter((patch) => !saving.includes(patch));
    // Saving may have opened a folder with preferences of its own.
    show(await storage.getSettings().catch(() => value));
  };

  return {
    storage: undefined,
    settings: DEFAULT_SETTINGS,
    loaded: false,
    unsaved: false,
    saveFailed: false,
    configure: (storage) => {
      pending = [];
      set({ storage, unsaved: false, saveFailed: false });
    },
    async load() {
      const { storage } = get();
      if (!storage) return;
      const started = ++version;
      const stored = await storage.getSettings();
      if (started === version) show(stored);
    },
    async replaceStored(change) {
      const before = pending;
      const forget = () => {
        // One made meanwhile is newer than the replacement.
        pending = pending.filter((patch) => !before.includes(patch));
        version++;
        set({ unsaved: pending.length > 0, saveFailed: false });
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
      pending = [...pending, patch];
      set({
        settings: withPatch(settings, patch),
        loaded: true,
        unsaved: true,
        saveFailed: false,
      });
      saveQueue = saveQueue
        .then(() => saveUpTo(patch, storage))
        .then(
          () => set({ unsaved: pending.length > 0 }),
          (error: unknown) => {
            console.error('Failed to save settings', error);
            // The save of a newer change tries this one again.
            if (pending.at(-1) === patch) set({ saveFailed: true });
          },
        );
      await saveQueue;
    },
  };
});
