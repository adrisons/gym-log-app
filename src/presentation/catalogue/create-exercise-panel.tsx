/**
 * ADR-0010: defines a brand-new catalogue `Exercise`, name and set-entry
 * template together — the `/exercises` screen previously offered no way
 * to add an exercise at all (only manage one already created implicitly
 * via the logging screen's "Create…" search shortcut, which always
 * defaults to Weight + Reps, no effort). Reuses `ExerciseTemplateFields`,
 * the same template controls `ExerciseTemplatePanel` edits an existing
 * exercise with, so a newly created exercise and a later template edit
 * never present different controls for the same thing.
 *
 * Blocks a name/alias collision the same way `ExerciseSearchField`'s
 * "create" shortcut already does (FR-015/FR-022: two exercises must never
 * end up sharing a name or alias) — Create disables with an explanatory
 * message once the trimmed, normalized name matches an existing exercise.
 *
 * `onCreate` is awaited here, not fire-and-forget: the button disables for
 * the duration of the write (blocking a double-tap from creating two
 * exercises for one name) and a rejection is caught and logged, leaving
 * the form open to retry rather than silently closing on failure — the
 * same convention `ExerciseTemplatePanel`'s own save button follows.
 */
import { useRef, useState } from 'react';
import { ExerciseTemplateFields } from '../logging/exercise-template-fields';
import type { CategoryChange } from '@/application/catalogue/categories';
import {
  isCompleteChoice,
  toCategoryChange,
} from '@/presentation/category/category-picker';
import type { CategoryChoice } from '@/presentation/category/category-picker';
import { normalize } from '@/application/logging/use-cases';
import type { Exercise, Load, Volume } from '@/application/logging/use-cases';
import { Icon } from '@/presentation/design/icons';
import { Modal } from '@/presentation/design/modal';
import { MAX_NAME_LENGTH } from '@/presentation/design/input-limits';
import '../logging/logging.css';

export interface NewExerciseInput {
  canonicalName: string;
  defaultLoadType: Load['kind'];
  defaultVolumeKind: Volume['kind'];
  trackEffort: boolean;
  category: CategoryChange | undefined;
}

export interface CreateExercisePanelProps {
  /** Checked for a name/alias collision before Create is ever enabled. */
  catalogue: Exercise[];
  onCreate: (input: NewExerciseInput) => Promise<void>;
  onClose: () => void;
}

export function CreateExercisePanel({
  catalogue,
  onCreate,
  onClose,
}: CreateExercisePanelProps) {
  const [name, setName] = useState('');
  const [loadType, setLoadType] = useState<Load['kind']>('weight');
  const [volumeKind, setVolumeKind] = useState<Volume['kind']>('reps');
  const [trackEffort, setTrackEffort] = useState(false);
  const [category, setCategory] = useState<CategoryChoice>({ kind: 'none' });
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const trimmedName = name.trim();
  const normalizedName = normalize(trimmedName);
  const collidesWith = catalogue.find((exercise) =>
    [exercise.canonicalName, ...exercise.aliases].some(
      (candidate) => normalize(candidate) === normalizedName,
    ),
  );
  const canSave =
    trimmedName !== '' &&
    !collidesWith &&
    isCompleteChoice(category) &&
    !submitting;

  async function handleCreate() {
    if (!canSave) return;
    setSubmitting(true);
    setFailed(false);
    try {
      await onCreate({
        canonicalName: trimmedName,
        defaultLoadType: loadType,
        defaultVolumeKind: volumeKind,
        trackEffort,
        category: toCategoryChange(undefined, category, catalogue, []),
      });
    } catch (error) {
      console.error('Failed to create exercise', error);
      setSubmitting(false);
      setFailed(true);
    }
  }

  return (
    <Modal
      title="New exercise"
      initialFocusRef={nameInputRef}
      onClose={onClose}
    >
      <label className="field-label">
        <span>Name</span>
        <input
          ref={nameInputRef}
          type="text"
          className="field-input"
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(event) => setName(event.target.value)}
        />
      </label>

      {collidesWith && (
        <p role="status">
          &quot;{trimmedName}&quot; is already used by &quot;
          {collidesWith.canonicalName}&quot;.
        </p>
      )}

      <ExerciseTemplateFields
        loadType={loadType}
        onLoadTypeChange={setLoadType}
        volumeKind={volumeKind}
        onVolumeKindChange={setVolumeKind}
        trackEffort={trackEffort}
        onTrackEffortChange={setTrackEffort}
        category={category}
        onCategoryChange={setCategory}
        catalogue={catalogue}
      />

      {failed && (
        <p role="alert">That exercise wasn&rsquo;t saved. Try again.</p>
      )}

      <button
        type="button"
        className="button button--primary button--icon-label"
        disabled={!canSave}
        aria-disabled={!canSave}
        onClick={() => void handleCreate()}
      >
        <Icon name="check" />
        Create exercise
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
