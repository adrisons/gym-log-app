/**
 * FR-004/005: a past session's full detail, editable after the fact.
 * Shares its editing rules (`application/logging/draft.ts`, through
 * `useSessionEdits`) and its blocks (`SessionBlocks`) with `LoggingScreen`.
 * Every change is one step in a history the header's Undo button walks back
 * (ADR-0026).
 *
 * Mirrors LoggingScreen's layout conventions (ADR-0011): every exercise
 * belongs to a real block — there is no implicit "loose" container any
 * more. "Add block" sits at the bottom; each block has its own "Add
 * exercise to …" footer control, and each exercise's set-entry template
 * (ADR-0006) is editable through its own menu.
 *
 * Saving is explicit (design-refinement request), the same as creating a
 * new session (`LoggingScreen`'s own "Log workout"): every edit here only
 * touches this screen's local `editable` state, and nothing reaches
 * `StoragePort.saveSession` until "Save session" is pressed. "Discard
 * changes" navigates away without saving instead. Both then leave for the
 * diary — there is nothing left on this screen to keep looking at once
 * either one runs. Scope note: "Discard changes" only ever covers this
 * screen's own block/exercise-entry/set edits (`editable`) — an exercise
 * *template* edit (`ExerciseTemplatePanel`'s own "Save changes") persists
 * immediately, the same as it does from `LoggingScreen`, since ADR-0006
 * already treats a template as catalogue-level and independent of any
 * particular session's edit history.
 *
 * Unsaved edits (`editable` differing from what was loaded) make every way
 * out ask first (`useLeaveGuard`, spec 021 FR-003). Saving never writes over
 * what another window did to the workout without asking (spec 023).
 */
import { usePageTitle } from '@/presentation/nav/page-title';
import { useStorageDurabilityStore } from '@/application/storage-durability-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router-dom';
import { requireStorage } from '@/application/storage-access';
import { useUnconfirmedEntryTracker } from '@/application/logging/unconfirmed-entry-tracker';
import { useLoggingSession } from '@/application/logging/logging-store';
import {
  editableToSession,
  sessionToEditable,
} from '@/application/diary/session-editing';
import { sameContent } from '@/application/logging/session-history';
import { searchExercises } from '@/application/search/exercise-search';
import { withChanged } from '@/application/logging/use-cases';
import { isConflict, isOutOfSpace } from '@/application/errors';
import { restoreNamedExercises } from '@/application/logging/restore-exercises';
import { repointReplaced } from '@/application/logging/exercise-references';
import type { SaveFailure } from '@/application/logging/logging-store';
import type {
  Exercise,
  Session,
  SessionId,
} from '@/application/logging/use-cases';
import { Icon } from '@/presentation/design/icons';
import { formatDiaryDate } from '@/presentation/design/format-date';
import { useBottomBarVisibility } from '@/presentation/design/scroll';
import {
  useScreenHeaderActions,
  useSetScreenTitle,
} from '@/presentation/nav/screen-title';
import { useLeaveGuard } from '@/presentation/nav/use-leave-guard';
import { NotFound } from '@/presentation/errors/not-found';
import { LoadFailed } from '@/presentation/errors/load-failed';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import { useDeletedWorkouts } from '@/application/diary/deleted-workouts-store';
import { SessionBlocks } from '../logging/session-blocks';
import { ExerciseCataloguePanel } from '../logging/exercise-catalogue-panel';
import { UndoButton } from '../logging/undo-button';
import { FailureBanner } from '../logging/save-failure-notice';
import { EditableTitle } from '@/presentation/design/editable-title';
import { SessionActionsMenu } from './session-actions-menu';
import { UnsavedChangesDialog } from './unsaved-changes-dialog';
import { ChangedElsewhereDialog } from './changed-elsewhere-dialog';
import { useSessionEdits } from './use-session-edits';
import './diary.css';

/** Another address is another workout: nothing of the last one stays. */
export function SessionDetailScreen() {
  const { sessionId } = useParams<{ sessionId: string }>();
  return sessionId ? (
    <SessionDetail key={sessionId} sessionId={sessionId as SessionId} />
  ) : null;
}

function SessionDetail({ sessionId }: { sessionId: SessionId }) {
  // Routed through the logging store's own action, not the bare use-case
  // directly: LoggingScreen reads its exercise templates from
  // `useLoggingSession.catalogue`, an independent in-memory copy that
  // survives navigation — bypassing it here would leave that store
  // showing the old template (and its set-entry controls) until its next
  // `initialize()`, long enough for a quick set entry there under
  // controls the user just changed on this screen.
  const editExerciseInSession = useLoggingSession((s) => s.editExercise);
  // Same reasoning as above: creating an exercise here must also land in
  // useLoggingSession.catalogue, or a stale search on LoggingScreen could
  // miss the new exercise or offer to create a duplicate of it.
  const createExerciseInSession = useLoggingSession((s) => s.createExercise);
  const [original, setOriginal] = useState<Session | undefined>(undefined);
  const {
    editable,
    dirty,
    lastLabel,
    load,
    actions,
    recordExerciseEdit,
    undoLast: undoLastEdit,
    forgetStep,
  } = useSessionEdits();
  // Updating the app would lose the edits.
  useEffect(() => {
    if (!dirty) return;
    const { increment, decrement } = useUnconfirmedEntryTracker.getState();
    increment();
    return decrement;
  }, [dirty]);
  const restoreExercise = useLoggingSession((s) => s.restoreExercise);
  const [catalogue, setCatalogue] = useState<Exercise[]>([]);
  const [editingExercise, setEditingExercise] = useState<Exercise | undefined>(
    undefined,
  );
  const [saving, setSaving] = useState(false);
  const [undoFailure, setUndoFailure] = useState<SaveFailure | undefined>(
    undefined,
  );
  const undoing = useRef(false);
  // ADR-0020: the Save/Discard bar is pinned while scrolling down.
  const [content, setContent] = useState<HTMLElement | null>(null);
  const actionsBar = useBottomBarVisibility(content);
  const [saveError, setSaveError] = useState(false);
  /** What storage holds instead of what was loaded; `null`: nothing. */
  const [elsewhere, setElsewhere] = useState<{ theirs: Session | null }>();
  // ADR-0027: no Save/Discard bar while any set is open for editing, so the
  // set form's own Save/Cancel are the only ones on screen.
  const [openSetEdits, setOpenSetEdits] = useState(0);
  const trackSetEdit = useCallback(() => {
    setOpenSetEdits((n) => n + 1);
    return () => setOpenSetEdits((n) => n - 1);
  }, []);
  // Every in-flight `createExerciseInSession` call (the two `onCreateExercise`
  // handlers below) — gates "Save session" shut while any is pending, so a
  // quick tap can't serialize `editable` from *before* that call's own
  // `addExercise` lands, silently dropping the new entry.
  const [pendingCreates, setPendingCreates] = useState(0);

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  // ADR-0019: the app menu is replaced by this screen's own "⋮" workout
  // menu, portalled into the header's slot.
  const headerActionsSlot = useScreenHeaderActions();

  // The title is the screen's own large heading (ADR-0034), so the header
  // carries none.
  useSetScreenTitle('', '/diary');
  const { asking, stay, leave } = useLeaveGuard(dirty);

  const [missing, setMissing] = useState(false);
  const { failed, retry } = useScreenLoad(
    useCallback(async () => {
      const storage = requireStorage();
      const [session, exercises] = await Promise.all([
        storage.getSession(sessionId),
        storage.listExercises(),
      ]);
      return () => {
        if (session) {
          setOriginal(session);
          load(sessionToEditable(session));
        }
        setMissing(!session);
        setCatalogue(exercises);
      };
    }, [sessionId, load]),
    {
      keepsEdits:
        dirty ||
        saving ||
        elsewhere !== undefined ||
        deleting ||
        openSetEdits > 0 ||
        pendingCreates > 0 ||
        editingExercise !== undefined,
    },
  );

  /** `replacing` is what storage is expected to hold. */
  const save = async (replacing: Session | null, restore = false) => {
    if (!editable || !original || pendingCreates > 0) return;
    // Asked inside the tap that saves; nothing waits for the answer.
    void useStorageDurabilityStore.getState().request();
    setSaving(true);
    setSaveError(false);
    const storage = requireStorage();
    const session = editableToSession(editable, original);
    try {
      // The other window may have merged or deleted an exercise kept here.
      const replaced = restore
        ? await restoreNamedExercises(storage, session, catalogue)
        : [];
      await storage.saveSession(repointReplaced(session, replaced), replacing);
      leave('/diary');
    } catch (error) {
      console.error('Failed to save session', error);
      setSaving(false);
      if (isConflict(error)) {
        // Whoever was leaving still is, once they have chosen.
        try {
          const theirs = await storage.getSession(original.id);
          setElsewhere({ theirs: theirs ?? null });
          return;
        } catch (readError) {
          console.error('Failed to read the other version', readError);
        }
      }
      setElsewhere(undefined);
      stay();
      setSaveError(true);
    }
  };

  const handleSave = () => {
    // Nothing to write, and writing could undo another window's change.
    if (!dirty) leave('/diary');
    else void save(original ?? null);
  };

  const takeTheirs = () => {
    const theirs = elsewhere?.theirs;
    setElsewhere(undefined);
    if (!theirs) {
      leave('/diary');
      return;
    }
    setOriginal(theirs);
    load(sessionToEditable(theirs));
    // It may name exercises created in the other window.
    void requireStorage()
      .listExercises()
      .then(setCatalogue, (error: unknown) => {
        console.error('Failed to read the exercises again', error);
      });
    stay();
  };

  const keepEditing = () => {
    setElsewhere(undefined);
    stay();
  };

  // Undo, offered by the diary, brings back what is stored: only unsaved
  // edits are lost for good, so only they are asked about (ADR-0049).
  const handleDelete = () => {
    if (!original || deleting) return;
    if (
      dirty &&
      !window.confirm(
        'Delete this workout? Undo won’t bring back your unsaved changes.',
      )
    ) {
      return;
    }
    setDeleting(true);
    setDeleteError(false);
    void useDeletedWorkouts
      .getState()
      .remove(requireStorage(), [original])
      .then((outcome) => {
        if (outcome.failures.length > 0) {
          setDeleting(false);
          setDeleteError(true);
          return;
        }
        leave('/diary');
      });
  };

  const handleDiscard = () => {
    if (
      dirty &&
      !window.confirm('Discard your unsaved changes to this session?')
    ) {
      return;
    }
    leave('/diary');
  };

  const undoLast = () => {
    // The step before this one can only be undone after it.
    if (undoing.current) return;
    const edit = undoLastEdit();
    if (!edit) return;
    setUndoFailure(undefined);
    undoing.current = true;
    void restoreExercise(edit)
      .then(
        (changed) => {
          forgetStep(edit);
          setCatalogue((current) => withChanged(current, changed));
        },
        (error: unknown) => {
          console.error('Failed to undo an exercise edit', error);
          setUndoFailure({
            action: 'exercise',
            outOfSpace: isOutOfSpace(error),
          });
        },
      )
      .finally(() => {
        undoing.current = false;
      });
  };

  const createExercise = async (blockId: string, name: string) => {
    setPendingCreates((n) => n + 1);
    try {
      const exercise = await createExerciseInSession({ canonicalName: name });
      setCatalogue((current) => [...current, exercise]);
      actions.addExercise(blockId, exercise.id);
    } finally {
      setPendingCreates((n) => n - 1);
    }
  };

  usePageTitle(
    missing
      ? 'Workout not found'
      : editable
        ? (editable.name ?? formatDiaryDate(editable.dateTime))
        : failed
          ? 'Workout'
          : undefined,
  );

  if (missing || !editable || !original) {
    return (
      <main className="screen session-detail-screen" aria-label="Session">
        {failed && <LoadFailed onRetry={retry} />}
        {missing && <NotFound message="This workout isn’t in your diary." />}
      </main>
    );
  }

  return (
    <>
      {undoFailure && <FailureBanner failure={undoFailure} fix=" Try again." />}
      <main
        ref={setContent}
        className="screen session-detail-screen"
        aria-label="Session detail"
      >
        {failed && <LoadFailed onRetry={retry} />}
        {elsewhere && (
          <ChangedElsewhereDialog
            deleted={!elsewhere.theirs}
            busy={saving || pendingCreates > 0}
            onKeepMine={() => void save(elsewhere.theirs, true)}
            onTakeTheirs={takeTheirs}
            onKeepEditing={keepEditing}
          />
        )}
        {/* While saving or deleting there is nothing to answer: it leaves once
            done, and saving would bring a deleted workout back. */}
        {asking && !saving && !deleting && !elsewhere && (
          <UnsavedChangesDialog
            busy={pendingCreates > 0}
            onSave={handleSave}
            onDiscard={() => leave('/diary')}
            onKeepEditing={stay}
          />
        )}
        {headerActionsSlot &&
          createPortal(
            <>
              <UndoButton label={lastLabel} onUndo={undoLast} />
              <SessionActionsMenu
                name={editable.name}
                busy={saving || deleting}
                onDelete={handleDelete}
              />
            </>,
            headerActionsSlot,
          )}
        {editingExercise && (
          // Rename + tracked fields in one modal (no merge/delete — those
          // rewrite history under this screen's in-memory edits).
          <ExerciseCataloguePanel
            key={editingExercise.id}
            exercise={editingExercise}
            catalogue={catalogue}
            hasHistory={false}
            search={(query) => searchExercises(query, catalogue)}
            onSave={async (changes) => {
              // Unlike LoggingScreen, this screen keeps its own separate
              // `catalogue` copy alongside the logging store's — awaits the
              // storage-backed actions first and only echoes the result into
              // that local copy on success, so a storage failure never
              // leaves this screen showing/recording against an unsaved
              // name or template (the panel just stays open instead).
              const result = await editExerciseInSession(
                editingExercise.id,
                changes,
              );
              if (result.status === 'saved') {
                const { edit, changed } = result;
                if (!sameContent(edit.before, edit.after)) {
                  recordExerciseEdit(edit);
                }
                setCatalogue((current) => withChanged(current, changed));
              }
              return result;
            }}
            onClose={() => setEditingExercise(undefined)}
          />
        )}

        <div className="session-heading">
          <h1 className="session-heading__title">
            <EditableTitle
              text={editable.name ?? formatDiaryDate(editable.dateTime)}
              value={editable.name ?? ''}
              label="Workout name"
              onRename={actions.renameSession}
            />
          </h1>
          {editable.name && (
            <span className="detail marked">
              {formatDiaryDate(editable.dateTime)}
            </span>
          )}
        </div>

        <SessionBlocks
          blocks={editable.blocks}
          catalogue={catalogue}
          search={(query) => searchExercises(query, catalogue)}
          actions={{
            ...actions,
            createExercise,
            editExercise: setEditingExercise,
          }}
          onSetEditStart={trackSetEdit}
        />

        <button
          type="button"
          className="button button--icon-label"
          onClick={actions.addBlock}
        >
          <Icon name="plus" />
          Add block
        </button>

        {saveError && (
          <p className="session-detail-screen__save-error" role="alert">
            Couldn&apos;t save your changes — check your connection and try
            again. Nothing here has been lost.
          </p>
        )}

        {deleteError && (
          <p className="session-detail-screen__save-error" role="alert">
            Couldn&apos;t delete this workout — try again. Nothing was removed.
          </p>
        )}

        {openSetEdits === 0 && (
          <div
            className={`session-detail-screen__actions${actionsBar.floating ? ' session-detail-screen__actions--floating' : ''}${actionsBar.hidden ? ' session-detail-screen__actions--hidden' : ''}`}
            onFocus={actionsBar.reveal}
          >
            <button
              type="button"
              className="button button--primary"
              disabled={saving || pendingCreates > 0}
              onClick={handleSave}
            >
              Save session
            </button>
            <button
              type="button"
              className="button"
              disabled={saving}
              onClick={handleDiscard}
            >
              Discard changes
            </button>
          </div>
        )}
      </main>
    </>
  );
}
