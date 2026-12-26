/**
 * FR-008, FR-026: a set's Volume in the set dialog — reps, duration or
 * distance, whichever the exercise's template (ADR-0006) says. Reps is a
 * plain text field with a digit keypad (ADR-0034); duration and distance
 * keep their numeric field between two quick-increment buttons, with the
 * step sizes from Settings (spec 006 FR-001/SC-003).
 */
import {
  MAX_DISTANCE_METRES,
  MAX_DURATION_SECONDS,
  MAX_REPS_TYPED,
} from '@/presentation/design/input-limits';
import './logging.css';

export type VolumeKind = 'reps' | 'duration' | 'distance';

/** Digits only, at least 1, capped (ADR-0020); anything else is "not set". */
export function parseReps(raw: string): number | undefined {
  const digits = raw.replace(/\D/g, '');
  const count = Number(digits);
  return count >= 1 ? Math.min(count, MAX_REPS_TYPED) : undefined;
}

export interface VolumeInputProps {
  kind: VolumeKind;
  value: number | undefined;
  durationIncrement: number;
  distanceIncrement: number;
  onValueChange: (value: number | undefined) => void;
}

export function VolumeInput({
  kind,
  value,
  durationIncrement,
  distanceIncrement,
  onValueChange,
}: VolumeInputProps) {
  if (kind === 'reps') {
    return (
      <label className="set-field">
        <span className="set-field__label detail">Reps</span>
        <span className="set-field__well">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            enterKeyHint="done"
            autoComplete="off"
            className="set-field__number"
            value={value ?? ''}
            onChange={(event) => onValueChange(parseReps(event.target.value))}
          />
        </span>
      </label>
    );
  }

  const meta =
    kind === 'duration'
      ? {
          label: 'Duration (s)',
          increment: durationIncrement,
          max: MAX_DURATION_SECONDS,
        }
      : {
          label: 'Distance (m)',
          increment: distanceIncrement,
          max: MAX_DISTANCE_METRES,
        };
  const min = 1;
  const current = value ?? 0;

  return (
    <div className="set-field">
      <span className="set-field__label detail" aria-hidden="true">
        {meta.label}
      </span>
      <span className="set-field__well">
        <button
          type="button"
          className="set-field__step"
          disabled={current <= min}
          aria-label={
            current <= min
              ? `Decrease ${meta.label} (already at the minimum)`
              : `Decrease ${meta.label} by ${meta.increment}`
          }
          onClick={() => onValueChange(Math.max(min, current - meta.increment))}
        >
          −{meta.increment}
        </button>
        <input
          type="number"
          inputMode="decimal"
          min={0}
          max={meta.max}
          step={0.5}
          className="set-field__number"
          aria-label={meta.label}
          value={value ?? ''}
          onChange={(event) => {
            const parsed = Number.parseFloat(event.target.value);
            onValueChange(
              Number.isFinite(parsed) && parsed >= min
                ? Math.min(parsed, meta.max)
                : undefined,
            );
          }}
        />
        <button
          type="button"
          className="set-field__step"
          aria-label={`Increase ${meta.label} by ${meta.increment}`}
          onClick={() =>
            onValueChange(Math.min(meta.max, current + meta.increment))
          }
        >
          +{meta.increment}
        </button>
      </span>
    </div>
  );
}
