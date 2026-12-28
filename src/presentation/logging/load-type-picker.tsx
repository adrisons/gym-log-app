/**
 * FR-009: chooses which of the four load kinds an exercise's sets use.
 * Reused by `ExerciseTemplatePanel` (ADR-0006) — the only place this
 * picker appears now; the set-entry form itself always shows the
 * exercise's current template, not a per-set switch.
 */
import type { Load } from '@/application/logging/use-cases';
import './logging.css';

export const LOAD_TYPE_OPTIONS: { kind: Load['kind']; label: string }[] = [
  { kind: 'weight', label: 'Weight' },
  { kind: 'bodyweight', label: 'Bodyweight' },
  { kind: 'freeText', label: 'Other' },
  { kind: 'none', label: 'None' },
];

export interface LoadTypePickerProps {
  selected: Load['kind'];
  onSelect: (kind: Load['kind']) => void;
}

export function LoadTypePicker({ selected, onSelect }: LoadTypePickerProps) {
  return (
    <div role="radiogroup" aria-label="Load type" className="set-row__inputs">
      {LOAD_TYPE_OPTIONS.map((option) => (
        <button
          key={option.kind}
          type="button"
          role="radio"
          aria-checked={option.kind === selected}
          className="button"
          onClick={() => onSelect(option.kind)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
