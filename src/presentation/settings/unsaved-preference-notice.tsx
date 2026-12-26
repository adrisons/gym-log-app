/** Says that a preference failed to save, and offers to try again (spec 014
 * FR-002). On Settings, and wherever reloading would lose it. */
import { useSettingsStore } from '@/application/settings-store';

export function UnsavedPreferenceNotice() {
  const saveFailed = useSettingsStore((state) => state.saveFailed);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  if (!saveFailed) return null;
  return (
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
  );
}
