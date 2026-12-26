import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/application/settings-store';
import { DEFAULT_SETTINGS, type Settings } from '@/application/ports/settings';
import { InMemoryStorage } from '../../support';

describe('settings read more than once at a time (spec 014)', () => {
  let storage: InMemoryStorage;
  let answers: ((settings: Settings) => void)[];

  beforeEach(() => {
    answers = [];
    storage = new InMemoryStorage();
    useSettingsStore.getState().configure(storage);
  });

  /** Reads wait for `answers` from now on. */
  const holdReads = () =>
    vi
      .spyOn(storage, 'getSettings')
      .mockImplementation(
        () => new Promise((resolve) => answers.push(resolve)),
      );

  const theme = () => useSettingsStore.getState().settings.theme;

  it('ignores an older read that finishes last', async () => {
    const { load } = useSettingsStore.getState();
    holdReads();
    const loads = [load(), load()];
    answers[1]!({ ...DEFAULT_SETTINGS, theme: 'dark' });
    answers[0]!({ ...DEFAULT_SETTINGS, theme: 'light' });
    await Promise.all(loads);
    expect(theme()).toBe('dark');
  });

  it('keeps a change made while reading', async () => {
    const { load, updateSettings } = useSettingsStore.getState();
    const reads = holdReads();
    const loading = load();
    reads.mockRestore();
    await updateSettings({ theme: 'dark' });
    answers[0]!(DEFAULT_SETTINGS);
    await loading;
    expect(theme()).toBe('dark');
  });

  it('says that a change is not stored until it is', async () => {
    const { updateSettings } = useSettingsStore.getState();
    const state = () => {
      const { unsaved, saveFailed } = useSettingsStore.getState();
      return [unsaved, saveFailed];
    };
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(storage, 'saveSettings').mockRejectedValueOnce(new Error('no'));
    const saving = updateSettings({ theme: 'dark' });
    expect(state()).toEqual([true, false]);
    await saving;
    expect(state()).toEqual([true, true]);
    await updateSettings({});
    expect(state()).toEqual([false, false]);
  });

  it('keeps a change that is not stored when it loads, unless they were replaced on purpose', async () => {
    const { updateSettings, load } = useSettingsStore.getState();
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(storage, 'saveSettings').mockRejectedValueOnce(new Error('no'));
    await updateSettings({ theme: 'dark' });
    await load();
    expect(useSettingsStore.getState()).toMatchObject({
      settings: { theme: 'dark' },
      saveFailed: true,
    });
    await useSettingsStore.getState().replaceStored(() => Promise.resolve());
    await load();
    expect(useSettingsStore.getState()).toMatchObject({
      settings: { theme: 'system' },
      unsaved: false,
      saveFailed: false,
    });
  });

  it('saves what was chosen while the preferences were replaced, and only that', async () => {
    const { updateSettings, replaceStored } = useSettingsStore.getState();
    await Promise.all([
      updateSettings({ theme: 'dark', defaultUnit: 'lb' }),
      replaceStored(() => storage.resetToFreshInstall([])),
      updateSettings({ firstDayOfWeek: 'sunday' }),
    ]);
    const expected = { ...DEFAULT_SETTINGS, firstDayOfWeek: 'sunday' };
    expect(await storage.getSettings()).toEqual(expected);
    expect(useSettingsStore.getState()).toMatchObject({
      settings: expected,
      unsaved: false,
    });

    await expect(
      replaceStored(() => Promise.reject(new Error('no'))),
    ).rejects.toThrow('no');
    await updateSettings({ theme: 'light' });
    expect((await storage.getSettings())?.theme).toBe('light');
  });

  it('changes only what was chosen in what is stored by then (spec 014 FR-012)', async () => {
    const { load, updateSettings } = useSettingsStore.getState();
    await load();
    const stored: Settings = {
      defaultUnit: 'lb',
      theme: 'light',
      firstDayOfWeek: 'sunday',
      quickIncrements: { durationSeconds: 7, distanceMetres: 70 },
    };
    await storage.saveSettings(stored);
    await Promise.all([
      updateSettings({ theme: 'dark' }),
      updateSettings({ quickIncrements: { durationSeconds: 9 } }),
    ]);
    const expected = {
      ...stored,
      theme: 'dark',
      quickIncrements: { durationSeconds: 9, distanceMetres: 70 },
    };
    expect(await storage.getSettings()).toEqual(expected);
    expect(useSettingsStore.getState().settings).toEqual(expected);
  });

  it('saves a failed change with the next one', async () => {
    const { updateSettings } = useSettingsStore.getState();
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(storage, 'saveSettings').mockRejectedValueOnce(new Error('no'));
    await updateSettings({ theme: 'dark' });
    await updateSettings({ defaultUnit: 'lb' });
    expect(await storage.getSettings()).toMatchObject({
      theme: 'dark',
      defaultUnit: 'lb',
    });
  });
});
