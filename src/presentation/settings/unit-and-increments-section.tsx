/**
 * FR-001: default unit (kg/lb) and quick increments (duration/distance —
 * weight has no quick-increment control, `docs/requirements.md` FR-3).
 * Every change applies immediately and persists (FR-002, no Save button).
 */
import { useSettingsStore } from '@/application/settings-store';

const UNITS: { value: 'kg' | 'lb'; label: string }[] = [
  { value: 'kg', label: 'Kilograms (kg)' },
  { value: 'lb', label: 'Pounds (lb)' },
];

export function UnitAndIncrementsSection() {
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.updateSettings);

  return (
    <section className="settings-section" aria-label="Unit and increments">
      <h2 className="settings-heading detail marked">Unit and increments</h2>

      <fieldset className="settings-choices">
        <legend className="field-label">Default unit</legend>
        {UNITS.map((unit) => (
          <label key={unit.value} className="button settings-choice">
            <input
              type="radio"
              name="settings-default-unit"
              value={unit.value}
              checked={settings.defaultUnit === unit.value}
              onChange={() => void updateSettings({ defaultUnit: unit.value })}
            />
            {unit.label}
          </label>
        ))}
      </fieldset>

      <label
        className="field-label settings-row"
        htmlFor="settings-duration-increment"
      >
        Duration quick increment (seconds)
        <input
          id="settings-duration-increment"
          className="field-input"
          type="number"
          inputMode="numeric"
          min={1}
          value={settings.quickIncrements.durationSeconds}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (!Number.isFinite(value) || value <= 0) return;
            void updateSettings({
              quickIncrements: { durationSeconds: value },
            });
          }}
        />
      </label>

      <label
        className="field-label settings-row"
        htmlFor="settings-distance-increment"
      >
        Distance quick increment (metres)
        <input
          id="settings-distance-increment"
          className="field-input"
          type="number"
          inputMode="numeric"
          min={1}
          value={settings.quickIncrements.distanceMetres}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (!Number.isFinite(value) || value <= 0) return;
            void updateSettings({
              quickIncrements: { distanceMetres: value },
            });
          }}
        />
      </label>
    </section>
  );
}
