import { beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '@/application/settings-store';
import { DEFAULT_SETTINGS, type Settings } from '@/application/ports/settings';
import { InMemoryStorage } from '../../support';

describe('settings read more than once at a time (spec 013)', () => {
  let answers: ((settings: Settings) => void)[];

  beforeEach(() => {
    answers = [];
    const storage = new InMemoryStorage();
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
});
