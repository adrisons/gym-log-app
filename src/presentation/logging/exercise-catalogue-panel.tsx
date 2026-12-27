/**
 * FR-017, FR-018, FR-020, FR-022: a single combined form for an existing
 * catalogue exercise — rename and set-entry template edits share one
 * "Save changes" button (no separate "Save name"/"Edit tracked fields…"
 * steps) — plus rename-collision → merge-offer, and delete-with-history
 * (confirm-or-merge-instead in the same popup).
 *
 * Rendered in the shared `Modal` (a drawer on phones, ADR-0023), so it
 * opens where the user is looking from any screen. Escape, Close or a
 * click on the backdrop dismiss it.
 *
 * `onMerge`/`onDeleteConfirm` are optional: the workout screens (new
 * session, session detail) offer rename + tracked fields only — merging or
 * deleting a catalogue exercise rewrites history and the in-progress
 * draft/edit under the user, so those live on the Exercises screen alone.
 * Without them the delete button and the collision's "Merge" option are
 * not rendered.
 */
import { useRef, useState } from 'react';
import type {
  Exercise,
  EditExerciseResult,
  ExerciseChanges,
  ExerciseId,
} from '@/application/logging/use-cases';
import {
  ExerciseTemplateFields,
  toCategoryChange,
} from './exercise-template-fields';
import type { CategoryDraft } from './exercise-template-fields';
import {
  findCategory,
  listCategories,
} from '@/application/catalogue/categories';
import { Icon } from '@/presentation/design/icons';
import { Modal } from '@/presentation/design/modal';
import { MAX_NAME_LENGTH } from '@/presentation/design/input-limits';
import './logging.css';

export interface ExerciseCataloguePanelProps {
  exercise: Exercise;
  /** Every exercise, for the categories in use. */
  catalogue: Exercise[];
  hasHistory: boolean;
  search: (query: string) => Exercise[];
  /** Saves the whole form at once, or nothing if the name is taken. */
  onSave: (changes: ExerciseChanges) => Promise<EditExerciseResult>;
  /** Omit to hide every merge affordance (workout screens). */
  onMerge?: ((survivorId: ExerciseId, loserId: ExerciseId) => void) | undefined;
  /** Omit to hide the delete button (workout screens). */
  onDeleteConfirm?: (() => void) | undefined;
  onClose: () => void;
}

type Mode = 'edit' | 'delete' | 'delete-merge-search';

export function ExerciseCataloguePanel({
  exercise,
  catalogue,
  hasHistory,
  search,
  onSave,
  onMerge,
  onDeleteConfirm,
  onClose,
}: ExerciseCataloguePanelProps) {
  const [mode, setMode] = useState<Mode>('edit');
  const [opened] = useState(exercise);
  const [newName, setNewName] = useState(exercise.canonicalName);
  const [loadType, setLoadType] = useState(exercise.defaultLoadType);
  const [volumeKind, setVolumeKind] = useState(exercise.defaultVolumeKind);
  const [trackEffort, setTrackEffort] = useState(exercise.trackEffort);
  const categories = listCategories(
    catalogue.filter((other) => other.id !== exercise.id),
  );
  const [initialCategory] = useState<CategoryDraft>(() => {
    const name = exercise.category?.name ?? '';
    // A shared colour stays with its category if this one gets another name.
    const shared = findCategory(name, categories) !== undefined;
    return { name, color: shared ? undefined : exercise.category?.color };
  });
  const [category, setCategory] = useState(initialCategory);
  const [collision, setCollision] = useState<
    Extract<EditExerciseResult, { status: 'collision' }> | undefined
  >(undefined);
  const [mergeQuery, setMergeQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const handleSaveSubmit = async () => {
    setSubmitting(true);
    setFailed(false);
    try {
      // Only what was changed here: the rest may have been changed elsewhere
      // since the form opened.
      const categoryChange = toCategoryChange(
        initialCategory,
        category,
        categories,
      );
      const result = await onSave({
        ...(newName !== opened.canonicalName && { canonicalName: newName }),
        ...(loadType !== opened.defaultLoadType && {
          defaultLoadType: loadType,
        }),
        ...(volumeKind !== opened.defaultVolumeKind && {
          defaultVolumeKind: volumeKind,
        }),
        ...(trackEffort !== opened.trackEffort && { trackEffort }),
        ...(categoryChange !== undefined && { category: categoryChange }),
      });
      if (result.status === 'collision') {
        setCollision(result);
        setSubmitting(false);
      } else {
        setCollision(undefined);
        onClose();
      }
    } catch (error) {
      console.error('Failed to save exercise changes', error);
      setSubmitting(false);
      setFailed(true);
    }
  };

  return (
    <Modal
      title={mode === 'edit' ? 'Edit exercise' : 'Delete exercise'}
      label={`Manage ${exercise.canonicalName}`}
      initialFocusRef={nameInputRef}
      onClose={onClose}
    >
      {mode === 'edit' && (
        <>
          <label className="field-label">
            <span>Rename exercise</span>
            <input
              ref={nameInputRef}
              type="text"
              className="field-input"
              value={newName}
              maxLength={MAX_NAME_LENGTH}
              onChange={(event) => setNewName(event.target.value)}
            />
          </label>

          <ExerciseTemplateFields
            loadType={loadType}
            onLoadTypeChange={setLoadType}
            volumeKind={volumeKind}
            onVolumeKindChange={setVolumeKind}
            trackEffort={trackEffort}
            onTrackEffortChange={setTrackEffort}
            category={category}
            onCategoryChange={setCategory}
            categories={categories}
          />

          {failed && (
            <p role="alert">
              That wasn&rsquo;t saved. Try again, or close it and open it again
              to see what has changed.
            </p>
          )}

          <button
            type="button"
            className="button button--primary button--icon-label"
            disabled={submitting}
            aria-disabled={submitting}
            onClick={() => void handleSaveSubmit()}
          >
            <Icon name="check" />
            Save changes
          </button>

          {collision && (
            <div role="alertdialog" aria-label="Name already in use">
              <p>
                &quot;{newName}&quot; is already used by &quot;
                {collision.collidesWith.canonicalName}&quot;.
                {onMerge && (
                  <>
                    {' '}
                    Merge {exercise.canonicalName} into{' '}
                    {collision.collidesWith.canonicalName}?
                  </>
                )}
              </p>
              <button
                type="button"
                className="button"
                onClick={() => {
                  setCollision(undefined);
                  setNewName(exercise.canonicalName);
                }}
              >
                Cancel rename
              </button>
              {onMerge && (
                <button
                  type="button"
                  className="button button--icon-label"
                  onClick={() => {
                    onMerge(collision.collidesWith.id, exercise.id);
                    setCollision(undefined);
                    onClose();
                  }}
                >
                  <Icon name="move-to" />
                  Merge (not undoable)
                </button>
              )}
            </div>
          )}

          {onDeleteConfirm && (
            <button
              type="button"
              className="button button--icon-label"
              onClick={() => setMode('delete')}
            >
              <Icon name="trash" />
              Delete exercise…
            </button>
          )}
        </>
      )}

      {mode === 'delete' && (
        <div role="alertdialog" aria-label={`Delete ${exercise.canonicalName}`}>
          {hasHistory ? (
            <>
              <p>
                {exercise.canonicalName} has recorded history. Deleting it
                removes every set that used it. Merge into another exercise
                instead?
              </p>
              <button
                type="button"
                className="button button--icon-label"
                onClick={() => setMode('delete-merge-search')}
              >
                <Icon name="move-to" />
                Merge instead
              </button>
              <button
                type="button"
                className="button button--icon-label"
                onClick={onDeleteConfirm}
              >
                <Icon name="trash" />
                Delete anyway
              </button>
            </>
          ) : (
            <button
              type="button"
              className="button button--icon-label"
              onClick={onDeleteConfirm}
            >
              <Icon name="trash" />
              Confirm delete
            </button>
          )}
          <button
            type="button"
            className="button button--icon-label"
            onClick={() => setMode('edit')}
          >
            <Icon name="close" />
            Cancel
          </button>
        </div>
      )}

      {mode === 'delete-merge-search' && (
        <div>
          <label className="field-label">
            <span>Merge into…</span>
            <input
              type="text"
              className="field-input"
              value={mergeQuery}
              onChange={(event) => setMergeQuery(event.target.value)}
            />
          </label>
          <ul className="exercise-search-field__results">
            {search(mergeQuery)
              .filter((candidate) => candidate.id !== exercise.id)
              .map((candidate) => (
                <li key={candidate.id}>
                  <button
                    type="button"
                    className="button button--icon-label"
                    onClick={() => {
                      onMerge?.(candidate.id, exercise.id);
                      onClose();
                    }}
                  >
                    <Icon name="move-to" />
                    Merge into {candidate.canonicalName} (not undoable)
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        className="button button--icon-label"
        onClick={onClose}
      >
        <Icon name="close" />
        Close
      </button>
    </Modal>
  );
}
