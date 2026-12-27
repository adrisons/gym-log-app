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
import {
  findCategory,
  nextCategoryColor,
} from '@/application/catalogue/categories';
import type {
  CategoryChange,
  CategoryColor,
  CategoryInUse,
  ExerciseCategory,
} from '@/application/catalogue/categories';
import { CategoryInput } from '@/presentation/category/category-input';
import { Icon } from '@/presentation/design/icons';
import { LoadTypePicker } from './load-type-picker';
import type { Load, Volume } from '@/application/logging/use-cases';
import './logging.css';

const VOLUME_KIND_LABELS: Record<Volume['kind'], string> = {
  reps: 'Reps',
  duration: 'Duration',
  distance: 'Distance',
};

/** A category being typed. `color` is what the user chose, if anything. */
export interface CategoryDraft {
  name: string;
  color: CategoryColor | undefined;
}

/** What `draft` stands for, given the other exercises' categories. */
export function toCategory(
  draft: CategoryDraft,
  categories: CategoryInUse[],
): ExerciseCategory | undefined {
  const name = draft.name.trim();
  if (name === '') return undefined;
  const known = findCategory(name, categories);
  if (known) return { name: known.name, color: known.color };
  return { name, color: draft.color ?? nextCategoryColor(categories) };
}

/** What turned `initial` into `draft`, if anything. A colour chosen for another
 * name doesn't count once the name is one that other exercises use. One chosen
 * for the exercise's own category does, even if it is shared by now: saving
 * says so (`changeCategory`). */
export function toCategoryChange(
  initial: CategoryDraft,
  draft: CategoryDraft,
  categories: CategoryInUse[],
): CategoryChange | undefined {
  const name = draft.name.trim();
  const renamed = name !== initial.name;
  if (name === '') return renamed ? null : undefined;
  const color = draft.color === initial.color ? undefined : draft.color;
  const known = findCategory(name, categories) !== undefined;
  if (renamed) return { name, ...(color && !known && { color }) };
  // Without a colour of its own at first, it was shared.
  const own = initial.color !== undefined || !known;
  return color && own ? { recolored: name, color } : undefined;
}

export interface ExerciseTemplateFieldsProps {
  loadType: Load['kind'];
  onLoadTypeChange: (kind: Load['kind']) => void;
  volumeKind: Volume['kind'];
  onVolumeKindChange: (kind: Volume['kind']) => void;
  trackEffort: boolean;
  onTrackEffortChange: (value: boolean) => void;
  category: CategoryDraft;
  onCategoryChange: (category: CategoryDraft) => void;
  /** Those of every other exercise: their colour isn't changed from here. */
  categories: CategoryInUse[];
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
  categories,
}: ExerciseTemplateFieldsProps) {
  const [expanded, setExpanded] = useState(false);
  const known = findCategory(category.name, categories);
  const color = known?.color ?? category.color ?? nextCategoryColor(categories);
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
            <CategoryInput
              label="Category"
              name={category.name}
              onNameChange={(name) => onCategoryChange({ ...category, name })}
              color={color}
              onColorChange={(chosen) =>
                onCategoryChange({ ...category, color: chosen })
              }
              suggestions={categories.map(({ name }) => name)}
              colorLocked={known !== undefined}
            >
              {known &&
                `Other exercises use “${known.name}”. Change its colour in Exercises, under Categories.`}
            </CategoryInput>
          </>
        )}
      </div>
    </>
  );
}
