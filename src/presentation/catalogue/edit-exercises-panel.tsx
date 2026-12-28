/**
 * Edits several exercises at once (spec 018 FR-003). Every field starts on
 * "No change", and only the others are saved.
 */
import { useState } from 'react';
import type {
  Exercise,
  ExerciseChanges,
} from '@/application/logging/use-cases';
import {
  CategoryPicker,
  isCompleteChoice,
  toCategoryChange,
} from '@/presentation/category/category-picker';
import type { CategoryChoice } from '@/presentation/category/category-picker';
import { Icon } from '@/presentation/design/icons';
import { Modal } from '@/presentation/design/modal';
import { VOLUME_KIND_LABELS } from '../logging/exercise-template-fields';
import { LOAD_TYPE_OPTIONS } from '../logging/load-type-picker';
import '../logging/logging.css';

type BulkChanges = Omit<ExerciseChanges, 'canonicalName'>;

const VOLUME_OPTIONS = (
  Object.keys(VOLUME_KIND_LABELS) as Exercise['defaultVolumeKind'][]
).map((kind) => ({ value: kind, label: VOLUME_KIND_LABELS[kind] }));
const LOAD_OPTIONS = LOAD_TYPE_OPTIONS.map(({ kind, label }) => ({
  value: kind,
  label,
}));
const EFFORT_OPTIONS = [
  { value: true, label: 'Track' },
  { value: false, label: "Don't track" },
];

function OptionalChoice<T extends string | boolean>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | undefined;
  onChange: (value: T | undefined) => void;
}) {
  return (
    <div className="field-label">
      <span>{label}</span>
      <div role="radiogroup" aria-label={label} className="set-row__inputs">
        {[{ value: undefined, label: 'No change' }, ...options].map(
          (option) => (
            <button
              key={option.label}
              type="button"
              role="radio"
              aria-checked={option.value === value}
              className="button"
              onClick={() => onChange(option.value)}
            >
              {option.label}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

export function EditExercisesPanel({
  exerciseIds,
  catalogue,
  onSave,
  onClose,
}: {
  exerciseIds: Exercise['id'][];
  catalogue: Exercise[];
  onSave: (changes: BulkChanges) => Promise<void>;
  onClose: () => void;
}) {
  const [loadType, setLoadType] = useState<Exercise['defaultLoadType']>();
  const [volumeKind, setVolumeKind] = useState<Exercise['defaultVolumeKind']>();
  const [trackEffort, setTrackEffort] = useState<boolean>();
  const [category, setCategory] = useState<CategoryChoice>({
    kind: 'unchanged',
  });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const changed =
    loadType !== undefined ||
    volumeKind !== undefined ||
    trackEffort !== undefined ||
    category.kind !== 'unchanged';
  const canSave = changed && isCompleteChoice(category) && !saving;

  const save = async () => {
    setSaving(true);
    setFailed(false);
    const categoryChange =
      category.kind === 'none'
        ? null
        : toCategoryChange(undefined, category, catalogue, exerciseIds);
    try {
      await onSave({
        ...(loadType !== undefined && { defaultLoadType: loadType }),
        ...(volumeKind !== undefined && { defaultVolumeKind: volumeKind }),
        ...(trackEffort !== undefined && { trackEffort }),
        ...(categoryChange !== undefined && { category: categoryChange }),
      });
    } catch (error) {
      console.error('Failed to edit exercises', error);
      setSaving(false);
      setFailed(true);
    }
  };

  return (
    <Modal
      title={
        exerciseIds.length === 1
          ? 'Edit 1 exercise'
          : `Edit ${exerciseIds.length} exercises`
      }
      onClose={onClose}
    >
      <CategoryPicker
        choice={category}
        onChange={setCategory}
        catalogue={catalogue}
        editedIds={exerciseIds}
        offerNoChange
      />
      <OptionalChoice
        label="Load type"
        options={LOAD_OPTIONS}
        value={loadType}
        onChange={setLoadType}
      />
      <OptionalChoice
        label="Volume kind"
        options={VOLUME_OPTIONS}
        value={volumeKind}
        onChange={setVolumeKind}
      />
      <OptionalChoice
        label="Effort"
        options={EFFORT_OPTIONS}
        value={trackEffort}
        onChange={setTrackEffort}
      />
      {!changed && (
        <p role="status">Nothing to save yet: choose what to change.</p>
      )}
      {failed && (
        <p role="alert">
          That wasn&rsquo;t saved. Try again, or close it and open it again to
          see what has changed.
        </p>
      )}
      <button
        type="button"
        className="button button--primary button--icon-label"
        disabled={!canSave}
        onClick={() => void save()}
      >
        <Icon name="check" />
        Save changes
      </button>
      <button
        type="button"
        className="button button--icon-label"
        onClick={onClose}
      >
        <Icon name="close" />
        Cancel
      </button>
    </Modal>
  );
}
