/**
 * FR-001-006: the Settings screen — unit/increments, theme, first day of
 * week, and the Data section (export/import/delete-everything).
 */
import { useCallback, useState } from 'react';
import { useSettingsStore } from '@/application/settings-store';
import { useSetScreenTitle } from '@/presentation/nav/screen-title';
import { applyTheme } from '@/presentation/theme';
import { LoadFailed } from '@/presentation/errors/load-failed';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import { UnitAndIncrementsSection } from './unit-and-increments-section';
import { ThemeSection } from './theme-section';
import { FirstDayOfWeekSection } from './first-day-of-week-section';
import { StorageStatusSection } from './storage-status-section';
import { StorageSizeSection } from './storage-size-section';
import { DataSection } from './data-section';
import './settings.css';

export function SettingsScreen() {
  useSetScreenTitle('Settings');
  const load = useSettingsStore((state) => state.load);
  const loaded = useSettingsStore((state) => state.loaded);
  // Forces `StorageSizeSection` to remount (and so recompute, FR-004) after
  // any data-changing flow in `DataSection` — import, delete-everything, or
  // this feature's own delete-old-data — without turning the readout into
  // a live/background-polling counter (Non-Goals): it only ever
  // recomputes in response to an actual change, on this screen's own
  // "re-read on mount" convention.
  const [dataVersion, setDataVersion] = useState(0);

  const saveFailed = useSettingsStore((state) => state.saveFailed);
  const updateSettings = useSettingsStore((state) => state.updateSettings);

  const loadAndApply = useCallback(
    async (options?: { replace: boolean }) => {
      await load(options);
      applyTheme(useSettingsStore.getState().settings.theme);
    },
    [load],
  );
  const { failed, retry } = useScreenLoad(loadAndApply);

  // Reloads Settings and re-applies the theme after a successful import or
  // delete-everything, both of which replace
  // persisted Settings out from under this screen's already-mounted
  // sections, which otherwise keep showing (and could re-save) their
  // pre-import in-memory values.
  const handleDataChanged = useCallback(async () => {
    await loadAndApply({ replace: true });
    setDataVersion((v) => v + 1);
    retry(); // Clears a failure from before.
  }, [loadAndApply, retry]);

  // Preferences that couldn't be read can't be edited either: the next load
  // would replace them. The data can still be reconnected or exported from
  // here (spec 014 FR-003).
  if (!loaded && !failed) {
    return <main className="screen settings-screen" aria-label="Settings" />;
  }

  return (
    <main className="screen settings-screen" aria-label="Settings">
      {failed ? (
        <LoadFailed onRetry={retry} />
      ) : (
        <>
          {saveFailed && (
            <section className="card message-card" role="alert">
              <p>Your last preference wasn&rsquo;t saved.</p>
              <button
                type="button"
                className="button button--primary"
                onClick={() => void updateSettings({})}
              >
                Try again
              </button>
            </section>
          )}
          <UnitAndIncrementsSection />
          <ThemeSection />
          <FirstDayOfWeekSection />
        </>
      )}
      <StorageStatusSection />
      <StorageSizeSection key={dataVersion} />
      <DataSection onDataChanged={handleDataChanged} />
    </main>
  );
}
