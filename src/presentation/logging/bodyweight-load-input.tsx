/**
 * FR-014: a Bodyweight load's optional signed added/assisted component.
 * The sign is picked with three choices and the figure typed positive,
 * because the iPhone's decimal keypad has no minus key (ADR-0034). Stored
 * as before: signed, within -300..+300 (matching the domain `createLoad`
 * bound), with 0 reading as "no component".
 */
import { useState } from 'react';
import './logging.css';

const MAX_KG = 300;
const STEP_KG = 2.5;

type Mode = 'body' | 'added' | 'assisted';

const MODES: { mode: Mode; label: string }[] = [
  { mode: 'body', label: 'Bodyweight' },
  { mode: 'added', label: '+ Added' },
  { mode: 'assisted', label: '− Assisted' },
];

export interface BodyweightLoadInputProps {
  addedOrAssistedKg: number | undefined;
  onChange: (kg: number | undefined) => void;
}

export function BodyweightLoadInput({
  addedOrAssistedKg,
  onChange,
}: BodyweightLoadInputProps) {
  const [mode, setMode] = useState<Mode>(
    addedOrAssistedKg === undefined
      ? 'body'
      : addedOrAssistedKg > 0
        ? 'added'
        : 'assisted',
  );
  const kg =
    addedOrAssistedKg === undefined ? undefined : Math.abs(addedOrAssistedKg);

  const emit = (nextMode: Mode, magnitude: number | undefined) => {
    // Decreasing past zero leaves no component, like typing 0.
    if (nextMode === 'body' || magnitude === undefined || magnitude <= 0) {
      onChange(undefined);
      return;
    }
    const clamped = Math.min(MAX_KG, magnitude);
    onChange(nextMode === 'added' ? clamped : -clamped);
  };

  return (
    <div className="set-field">
      <span className="set-field__label">
        <span className="detail">Load</span>
        <span className="detail">
          {addedOrAssistedKg === undefined
            ? 'Bodyweight only'
            : `Bodyweight ${addedOrAssistedKg > 0 ? '+' : ''}${addedOrAssistedKg} kg`}
        </span>
      </span>
      <div
        className="set-field__segments"
        role="group"
        aria-label="Bodyweight load"
      >
        {MODES.map((option) => (
          <button
            key={option.mode}
            type="button"
            className="set-field__segment"
            aria-pressed={mode === option.mode}
            onClick={() => {
              setMode(option.mode);
              emit(option.mode, kg);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      {mode !== 'body' && (
        <span className="set-field__well">
          <button
            type="button"
            className="set-field__step"
            aria-label={`Decrease weight by ${STEP_KG}`}
            disabled={kg === undefined}
            onClick={() => emit(mode, (kg ?? 0) - STEP_KG)}
          >
            −{STEP_KG}
          </button>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={MAX_KG}
            step={0.5}
            className="set-field__number"
            aria-label={mode === 'added' ? 'Added kg' : 'Assisted kg'}
            value={kg ?? ''}
            onChange={(event) => {
              const raw = event.target.value;
              emit(mode, raw === '' ? undefined : Math.abs(Number(raw)) || 0);
            }}
          />
          <button
            type="button"
            className="set-field__step"
            aria-label={`Increase weight by ${STEP_KG}`}
            onClick={() => emit(mode, (kg ?? 0) + STEP_KG)}
          >
            +{STEP_KG}
          </button>
        </span>
      )}
    </div>
  );
}
