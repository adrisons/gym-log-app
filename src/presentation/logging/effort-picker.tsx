/**
 * FR-004/FR-013: effort as a slider, 1-5, with a bubble over the thumb
 * naming the level — never a bare digit (ADR-0003, ADR-0034). Effort is
 * optional, so the slider's first stop is "Not recorded".
 */
import { useId } from 'react';
import type { CSSProperties } from 'react';
import { effortTone, formatEffort } from '@/application/logging/view-models';
import './logging.css';

type EffortLevel = 1 | 2 | 3 | 4 | 5;

const MAX = 5;

export interface EffortPickerProps {
  value: EffortLevel | undefined;
  onChange: (value: EffortLevel | undefined) => void;
}

export function EffortPicker({ value, onChange }: EffortPickerProps) {
  const id = useId();
  const word = formatEffort(value) ?? 'Not recorded';
  const tone = value === undefined ? undefined : effortTone(value);
  return (
    <div
      className={`set-field effort-slider${tone ? ` effort-slider--${tone}` : ''}`}
      style={{ '--effort-position': (value ?? 0) / MAX } as CSSProperties}
    >
      <label className="set-field__label detail" htmlFor={id}>
        Effort
      </label>
      <div className="effort-slider__track">
        <output className="effort-slider__tooltip" htmlFor={id}>
          {word}
        </output>
        <input
          id={id}
          type="range"
          min={0}
          max={MAX}
          step={1}
          value={value ?? 0}
          aria-valuetext={word}
          onChange={(event) => {
            const level = Number(event.target.value);
            onChange(level === 0 ? undefined : (level as EffortLevel));
          }}
        />
      </div>
    </div>
  );
}
