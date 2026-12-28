/**
 * The load-type/volume-kind/track-effort controls shared by
 * `ExerciseTemplatePanel` (editing an existing exercise's template,
 * ADR-0006) and `CreateExercisePanel` (ADR-0010: defining a *new*
 * exercise's template at creation time) — factored out so the two forms
 * can never drift apart on what a "set-entry template" actually consists
 * of. What few exercises need, tracking effort and the category (spec 016),
 * is under a collapsed "Advanced settings".
 */
import { useState } from 'react';
import { CategoryPicker } from '@/presentation/category/category-picker';
import type { CategoryChoice } from '@/presentation/category/category-picker';
import { Icon } from '@/presentation/design/icons';
import { LoadTypePicker } from './load-type-picker';
import type { Exercise, Load, Volume } from '@/application/logging/use-cases';
import './logging.css';

export const VOLUME_KIND_LABELS: Record<Volume['kind'], string> = {
  reps: 'Reps',
  duration: 'Duration',
  distance: 'Distance',
};

export interface ExerciseTemplateFieldsProps {
  loadType: Load['kind'];
  onLoadTypeChange: (kind: Load['kind']) => void;
  volumeKind: Volume['kind'];
  onVolumeKindChange: (kind: Volume['kind']) => void;
  trackEffort: boolean;
  onTrackEffortChange: (value: boolean) => void;
  category: CategoryChoice;
  onCategoryChange: (category: CategoryChoice) => void;
  /** Every exercise, for the categories in use. */
  catalogue: Exercise[];
  /** Absent for a new exercise. */
  exerciseId?: Exercise['id'];
}

export function ExerciseTemplateFields({
  loadType,
  onLoadTypeChange,
  volumeKind,
  onVolumeKindChange,
  trackEffort,
  onTrackEffortChange,
  category,
  onCategoryChange,
  catalogue,
  exerciseId,
}: ExerciseTemplateFieldsProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <div className="field-label">
        <span>Load type</span>
        <LoadTypePicker selected={loadType} onSelect={onLoadTypeChange} />
      </div>

      <div className="field-label">
        <span>Volume kind</span>
        <div
          role="radiogroup"
          aria-label="Volume kind"
          className="set-row__inputs"
        >
          {(Object.keys(VOLUME_KIND_LABELS) as Volume['kind'][]).map((kind) => (
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={kind === volumeKind}
              className="button"
              onClick={() => onVolumeKindChange(kind)}
            >
              {VOLUME_KIND_LABELS[kind]}
            </button>
          ))}
        </div>
      </div>

      <div className="advanced-settings">
        <button
          type="button"
          className="button button--quiet button--icon-label advanced-settings__toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          Advanced settings
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} />
        </button>
        {expanded && (
          <>
            <label className="exercise-template-panel__checkbox-label">
              <input
                type="checkbox"
                checked={trackEffort}
                onChange={(event) => onTrackEffortChange(event.target.checked)}
              />
              <span>Track effort for this exercise</span>
            </label>
            <CategoryPicker
              choice={category}
              onChange={onCategoryChange}
              catalogue={catalogue}
              editedIds={exerciseId ? [exerciseId] : []}
            />
          </>
        )}
      </div>
    </>
  );
}
