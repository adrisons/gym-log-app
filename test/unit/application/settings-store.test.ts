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
    storage.getSettings = () => new Promise((resolve) => answers.push(resolve));
    useSettingsStore.getState().configure(storage);
  });

  const theme = () => useSettingsStore.getState().settings.theme;

  it('ignores an older read that finishes last', async () => {
    const { load } = useSettingsStore.getState();
    const loads = [load(), load()];
    answers[1]!({ ...DEFAULT_SETTINGS, theme: 'dark' });
    answers[0]!({ ...DEFAULT_SETTINGS, theme: 'light' });
    await Promise.all(loads);
    expect(theme()).toBe('dark');
  });

  it('keeps a change made while reading', async () => {
    const { load, updateSettings } = useSettingsStore.getState();
    const loading = load();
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
    vi.spyOn(storage, 'getSettings').mockResolvedValue(undefined);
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

  it('never saves again what was waiting when the preferences were replaced', async () => {
    const { updateSettings, replaceStored } = useSettingsStore.getState();
    const steps: string[] = [];
    vi.spyOn(storage, 'saveSettings').mockImplementation((settings) => {
      steps.push(settings.theme);
      return Promise.resolve();
    });
    await Promise.all([
      updateSettings({ theme: 'dark' }),
      replaceStored(() => {
        steps.push('replaced');
        return Promise.resolve();
      }),
      updateSettings({ theme: 'light' }),
    ]);
    expect(steps).toEqual(['dark', 'replaced']);
    expect(useSettingsStore.getState().unsaved).toBe(false);

    await expect(
      replaceStored(() => Promise.reject(new Error('no'))),
    ).rejects.toThrow('no');
    await updateSettings({ theme: 'light' });
    expect(steps).toHaveLength(3);
  });
});
