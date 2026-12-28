/**
 * FR-5 — "Merge duplicates from the catalogue screen": a dedicated
 * exercise-management screen, separate from Logging so that screen stays
 * focused on recording sets (docs/design.md §2 "one clear primary action
 * per screen"). Reads/writes storage directly via `requireStorage()` and
 * the same use-cases the logging store wraps — this screen has no draft
 * state of its own, only catalogue reads and management writes.
 *
 * ADR-0010: also creates a brand-new exercise (name + set-entry template
 * together, `CreateExercisePanel`). An existing exercise's management form
 * (`ExerciseCataloguePanel`) opens inline in place of the tapped row's name
 * and "Manage" button, and combines rename + set-entry template editing
 * into that one form — previously two separate steps, each only reachable
 * per-entry from Logging/SessionDetail.
 *
 * ADR-0040: an exercise's name opens its detail (`ProgressionScreen`).
 *
 * ADR-0026: "Select" turns every card into a toggle, to delete several
 * exercises at once after one confirmation, or to edit them (spec 018).
 * Neither can be undone.
 */
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { CategoryDot } from '@/presentation/category/category-dot';
import { requireStorage } from '@/application/storage-access';
import { useLoggingSession } from '@/application/logging/logging-store';
import { FULL_RANGE } from '@/application/date-range';
import { searchExercises } from '@/application/search/exercise-search';
import {
  exerciseIndexLetter,
  sortByExerciseName,
} from '@/application/catalogue/exercise-index';
import type { Exercise, Session } from '@/application/logging/use-cases';
import { findUnusedExercises } from '@/application/catalogue/unused-exercises';
import { Icon } from '@/presentation/design/icons';
import { SearchField } from '@/presentation/design/search-field';
import { ScrollScrubber } from '@/presentation/design/scroll-scrubber';
import { ScrollToTopButton } from '@/presentation/design/scroll-to-top-button';
import { useSetScreenTitle } from '@/presentation/nav/screen-title';
import { LoadFailed } from '@/presentation/errors/load-failed';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import { Modal } from '@/presentation/design/modal';
import {
  SelectionBar,
  SelectToggle,
  useSelection,
} from '@/presentation/design/selection';
import { ExerciseCataloguePanel } from '../logging/exercise-catalogue-panel';
import { CreateExercisePanel } from './create-exercise-panel';
import { EditExercisesPanel } from './edit-exercises-panel';
import './catalogue.css';

function ExerciseName({ exercise }: { exercise: Exercise }) {
  return (
    <span className="catalogue-screen__name">
      <span>{exercise.canonicalName}</span>
      {exercise.category && (
        <span className="category-label detail">
          <CategoryDot color={exercise.category.color} />
          <span>{exercise.category.name}</span>
        </span>
      )}
    </span>
  );
}

export function ExerciseCatalogueScreen() {
  useSetScreenTitle('Exercises');
  // Rename/merge/delete all go through the logging store's own actions,
  // not the bare use-case functions directly: those actions also re-sync
  // the store's in-memory `draft`/`catalogue` from storage afterward.
  // Skipping that would leave LoggingScreen showing a stale catalogue
  // (rename) or draft (merge/delete) until its next `initialize()` — long
  // enough for a quick edit there to read/write against data this screen
  // just changed underneath it (e.g. offering to create a duplicate of an
  // exercise that was just renamed, or resurrecting a reference to one
  // merged-away/deleted).
  const editExerciseInSession = useLoggingSession((s) => s.editExercise);
  const mergeExercisesInSession = useLoggingSession((s) => s.mergeExercises);
  const deleteExerciseCascadeInSession = useLoggingSession(
    (s) => s.deleteExerciseCascade,
  );
  // ADR-0010: creating an exercise and editing its template both go
  // through the logging store's own actions too, for the same reason
  // rename/merge/delete already do (this screen's own doc comment above) —
  // otherwise LoggingScreen could search a stale catalogue missing a
  // brand-new exercise, or keep recording sets under a template just
  // changed here.
  const createExerciseInSession = useLoggingSession((s) => s.createExercise);
  const [catalogue, setCatalogue] = useState<Exercise[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [unused, setUnused] = useState<Exercise[]>([]);
  const [query, setQuery] = useState('');
  const [managing, setManaging] = useState<Exercise | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const selection = useSelection();
  const editExercisesInSession = useLoggingSession((s) => s.editExercises);
  const [editingSelected, setEditingSelected] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const [changeError, setChangeError] = useState<string>();

  const load = useCallback(async () => {
    const storage = requireStorage();
    const [exercises, allSessions, draft] = await Promise.all([
      storage.listExercises(),
      storage.listSessions(FULL_RANGE),
      storage.getDraft(),
    ]);
    return () => {
      setUnused(
        findUnusedExercises(
          exercises,
          draft ? [...allSessions, draft] : allSessions,
        ),
      );
      setCatalogue(exercises);
      setSessions(allSessions);
    };
  }, []);
  // Also after a rename, a merge or a delete.
  const { failed, retry: refresh } = useScreenLoad(load);

  // Alphabetical whether or not a search is narrowing the list (ADR-0024).
  const results = sortByExerciseName(searchExercises(query, catalogue));
  const hasHistory = (exerciseId: Exercise['id']): boolean =>
    sessions.some((session) =>
      session.blocks.some((block) =>
        block.exercises.some((entry) => entry.exerciseId === exerciseId),
      ),
    );

  const selectedIds = catalogue
    .map((exercise) => exercise.id)
    .filter((id) => selection.selected.has(id));
  const withHistory = selectedIds.filter(hasHistory).length;
  const countLabel = `${selectedIds.length} exercise${selectedIds.length === 1 ? '' : 's'}`;

  const applyChange = async (change: Promise<void>) => {
    setChangeError(undefined);
    try {
      await change;
    } catch (error) {
      console.error('Failed to change the catalogue', error);
      setManaging(undefined); // It covers the message.
      setChangeError(error instanceof Error ? error.message : 'Try again.');
    }
    refresh();
  };

  // One at a time: each delete rewrites sessions, and the next must see it.
  const deleteSelected = async () => {
    setDeleting(true);
    setDeleteError(false);
    try {
      for (const id of selectedIds) {
        await deleteExerciseCascadeInSession(id, hasHistory(id), true);
      }
    } catch (error) {
      console.error('Failed to delete exercises', error);
      setDeleteError(true);
    }
    refresh();
    setDeleting(false);
    setConfirmingDelete(false);
    selection.stop();
  };

  if (failed) {
    return (
      <main className="screen catalogue-screen" aria-label="Manage exercises">
        <LoadFailed onRetry={refresh} />
      </main>
    );
  }

  return (
    <main
      className="screen catalogue-screen screen--floating-actions"
      aria-label="Manage exercises"
    >
      <SearchField
        label="Exercise name"
        placeholder="Search the catalogue"
        value={query}
        onChange={setQuery}
      >
        {!selection.active && <SelectToggle selection={selection} />}
      </SearchField>
      <Link to="/exercises/categories" className="catalogue-screen__categories">
        Categories
        <Icon name="chevron-right" size={18} />
      </Link>
      {!selection.active && unused.length > 0 && (
        <div className="card catalogue-screen__unused">
          <p>
            {unused.length === 1
              ? '1 exercise was created over a week ago and never used.'
              : `${unused.length} exercises were created over a week ago and never used.`}
          </p>
          <button
            type="button"
            className="button button--quiet catalogue-screen__select-unused"
            onClick={() => {
              setQuery('');
              selection.start(unused.map((exercise) => exercise.id));
            }}
          >
            {unused.length === 1 ? 'Select it' : 'Select them all'}
          </button>
        </div>
      )}
      {selection.active && (
        <SelectionBar
          noun="exercise"
          selection={selection}
          onEdit={() => setEditingSelected(true)}
          onDelete={() => setConfirmingDelete(true)}
        />
      )}
      {deleteError && (
        <p className="catalogue-screen__error" role="alert">
          Couldn&apos;t delete every exercise — the ones still listed are
          unchanged.
        </p>
      )}

      {changeError && (
        <p className="catalogue-screen__error" role="alert">
          That change couldn&apos;t be made. {changeError}
        </p>
      )}

      {creating && (
        <CreateExercisePanel
          catalogue={catalogue}
          onCreate={async (input) => {
            await createExerciseInSession(input);
            setCreating(false);
            refresh();
          }}
          onClose={() => setCreating(false)}
        />
      )}

      {results.length === 0 && (
        <p className="empty-text">
          {catalogue.length === 0 ? (
            'No exercises in your catalogue yet.'
          ) : (
            <>No exercises match &ldquo;{query}&rdquo;.</>
          )}
        </p>
      )}

      <ul className="list catalogue-screen__list">
        {results.map((exercise) => (
          <li
            key={exercise.id}
            data-scrub-label={exerciseIndexLetter(exercise.canonicalName)}
          >
            {selection.active ? (
              <button
                type="button"
                className="list-row catalogue-screen__row selectable-card"
                aria-pressed={selection.selected.has(exercise.id)}
                onClick={() => selection.toggle(exercise.id)}
              >
                <ExerciseName exercise={exercise} />
              </button>
            ) : (
              <div className="list-row catalogue-screen__row">
                <Link
                  to={`/exercises/${exercise.id}/progression`}
                  state={{ from: '/exercises' }}
                  className="catalogue-screen__open"
                >
                  <ExerciseName exercise={exercise} />
                </Link>
                <button
                  type="button"
                  className="button button--quiet button--icon-label catalogue-screen__manage"
                  aria-label={`Manage ${exercise.canonicalName}`}
                  onClick={() => setManaging(exercise)}
                >
                  <Icon name="pencil" />
                  <span className="detail">Manage</span>
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {results.length > 0 && (
        <p className="list-end detail">
          That&apos;s every exercise — room for one more on the rack!
        </p>
      )}

      {managing && (
        <ExerciseCataloguePanel
          key={managing.id}
          exercise={managing}
          catalogue={catalogue}
          hasHistory={hasHistory(managing.id)}
          search={(q) => searchExercises(q, catalogue)}
          onSave={async (changes) => {
            const result = await editExerciseInSession(managing.id, changes);
            if (result.status === 'saved') refresh();
            return result;
          }}
          onMerge={(survivorId, loserId) => {
            void applyChange(mergeExercisesInSession(survivorId, loserId));
          }}
          onDeleteConfirm={() => {
            void applyChange(
              deleteExerciseCascadeInSession(
                managing.id,
                hasHistory(managing.id),
                true,
              ),
            ).then(() => setManaging(undefined));
          }}
          onClose={() => setManaging(undefined)}
        />
      )}
      <ScrollScrubber />
      <ScrollToTopButton />
      {!selection.active && (
        <button type="button" className="fab" onClick={() => setCreating(true)}>
          <Icon name="plus" />
          New exercise
        </button>
      )}
      {editingSelected && (
        <EditExercisesPanel
          exerciseIds={selectedIds}
          catalogue={catalogue}
          onSave={async (changes) => {
            await editExercisesInSession(selectedIds, changes);
            setEditingSelected(false);
            selection.stop();
            refresh();
          }}
          onClose={() => setEditingSelected(false)}
        />
      )}
      {confirmingDelete && (
        <Modal
          role="alertdialog"
          title={`Delete ${countLabel}?`}
          onClose={() => setConfirmingDelete(false)}
        >
          <p>
            {withHistory > 0
              ? `${withHistory} of them ${withHistory === 1 ? 'has' : 'have'} recorded history: every set that used ${withHistory === 1 ? 'it' : 'them'} is removed too. `
              : ''}
            This can&apos;t be undone.
          </p>
          <div className="dialog__actions">
            <button
              type="button"
              className="button button--danger button--icon-label"
              disabled={deleting}
              onClick={() => void deleteSelected()}
            >
              <Icon name="trash" />
              Delete
            </button>
            <button
              type="button"
              className="button"
              disabled={deleting}
              onClick={() => setConfirmingDelete(false)}
            >
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
