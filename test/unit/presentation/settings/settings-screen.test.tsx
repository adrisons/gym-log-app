import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render as renderBare, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { SettingsScreen } from '@/presentation/settings/settings-screen';
import { useStorageAccess } from '@/application/storage-access';
import { useFileExchangeAccess } from '@/application/file-exchange-access';
import { useSettingsStore } from '@/application/settings-store';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { InMemoryStorage, InMemoryFileExchange } from '../../../support';

const render = (ui: ReactElement) => renderBare(ui, { wrapper: MemoryRouter });

describe('SettingsScreen (spec 006 FR-001-006)', () => {
  let storage: InMemoryStorage;

  beforeEach(() => {
    storage = new InMemoryStorage();
    useStorageAccess.getState().configure(storage);
    useFileExchangeAccess.getState().configure(new InMemoryFileExchange());
    useSettingsStore.getState().configure(storage);
    useSettingsStore.setState({
      settings: useSettingsStore.getState().settings,
      loaded: false,
    });
    useStorageStatusStore.getState().configure(storage);
    useStorageStatusStore.setState({ status: undefined, loaded: false });
  });

  it('renders every section once loaded', async () => {
    render(<SettingsScreen />);
    await waitFor(() =>
      expect(
        screen.getByRole('region', { name: 'Unit and increments' }),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole('region', { name: 'Theme' })).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'First day of the week' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Storage' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Data' })).toBeInTheDocument();
  });

  it('changing the default unit applies immediately and persists (FR-001/002, SC-003)', async () => {
    const user = userEvent.setup();
    render(<SettingsScreen />);
    await waitFor(() =>
      expect(
        screen.getByRole('radio', { name: 'Pounds (lb)' }),
      ).toBeInTheDocument(),
    );

    await user.click(screen.getByRole('radio', { name: 'Pounds (lb)' }));

    await waitFor(async () => {
      const saved = await storage.getSettings();
      expect(saved?.defaultUnit).toBe('lb');
    });
    expect(screen.getByRole('radio', { name: 'Pounds (lb)' })).toBeChecked();
  });

  it('changing first day of week persists (FR-018 dependency)', async () => {
    const user = userEvent.setup();
    render(<SettingsScreen />);
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Sunday' })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole('radio', { name: 'Sunday' }));

    await waitFor(async () => {
      const saved = await storage.getSettings();
      expect(saved?.firstDayOfWeek).toBe('sunday');
    });
  });

  it('applies the theme it reads, and offers to save a change again (spec 014)', async () => {
    await storage.saveSettings({
      ...useSettingsStore.getState().settings,
      theme: 'dark',
    });
    render(<SettingsScreen />);
    await screen.findByRole('radio', { name: 'Light' });
    expect(document.documentElement.dataset.theme).toBe('dark');

    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(storage, 'saveSettings').mockRejectedValueOnce(new Error('no'));
    await userEvent.click(screen.getByRole('radio', { name: 'Light' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Try again' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    );
    expect((await storage.getSettings())?.theme).toBe('light');
  });
});
