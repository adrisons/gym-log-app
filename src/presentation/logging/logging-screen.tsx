/**
 * The logging screen root (FR-001). Calls `initialize` on mount; renders
 * whatever draft comes back with no loading spinner (constitution
 * Principle II, `docs/design.md` §4.4 — the fake/real port both resolve
 * fast enough that there is nothing meaningful to show a spinner for).
 *
 * Takes no `StoragePort` prop — the composition root calls
 * `useLoggingSession.getState().configure(storage)` once, before this
 * screen first renders; `presentation/` must never see a persistence type
 * (`docs/architecture.md`'s table), so every store action already knows
 * which port to use (`logging-store.ts`).
 *
 * US2: renders through `SessionBlocks` — blocks are now
 * user-visible/manageable (create, rename, reorder, delete-with-undo),
 * replacing US1's flat list. Exercise catalogue management (rename/merge/
 * delete) lives on its own `/exercises` screen so this one stays focused
 * on the single primary action of recording a set (docs/design.md §2).
 *
 * ADR-0011: every exercise now always belongs to a real block — the
 * earlier `loose` container for an exercise added without ever tapping
 * "Add block" is retired. `createDraft` seeds a fresh draft with one
 * unnamed block already in it, so there is always at least one block to
 * add an exercise to; the only way to add one is each block's own "Add
 * exercise to …" footer control, and "Add block" (bottom of the screen)
 * is how a second one gets created.
 *
 * `docs/requirements.md` FR-1 (design-refinement pass): reached from a
 * floating action on the diary rather than a nav tab, so a "‹ Diary" link
 * replaces what used to be implicit (the logging screen no longer lives
 * at the app's root). Logging a workout is acknowledged by `celebrate`
 * (ADR-0025), fired from the button only when `registerWorkout` succeeded —
 * the store's `justRegisteredWorkout` flag says so (ADR-0009, D16).
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  useLoggingSession,
  draftHasContent,
} from '@/application/logging/logging-store';
import { editSinceOpened } from '@/application/logging/use-cases';
import type { Exercise } from '@/application/logging/use-cases';
import { celebrate } from '@/presentation/design/celebrate';
import { EditableTitle } from '@/presentation/design/editable-title';
import { Icon } from '@/presentation/design/icons';
import { prefersReducedMotion } from '@/presentation/design/motion';
import { useBottomBarVisibility } from '@/presentation/design/scroll';
import { SessionDateTimeField } from './session-date-time-field';
import { SessionBlocks } from './session-blocks';
import { ExerciseCataloguePanel } from './exercise-catalogue-panel';
import { UndoToast } from './undo-toast';
import { UndoButton } from './undo-button';
import { LoadFailed } from '@/presentation/errors/load-failed';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import { SaveFailureNotice } from './save-failure-notice';
import './logging.css';

const UNDO_MESSAGES = {
  block: 'Block deleted',
  exerciseEntry: 'Exercise deleted',
  set: 'Set deleted',
} as const;

export function LoggingScreen() {
  const navigate = useNavigate();
  const draft = useLoggingSession((s) => s.draft);
  const pendingDraft = useLoggingSession((s) => s.pendingDraft);
  const recoverPendingDraft = useLoggingSession((s) => s.recoverPendingDraft);
  const discardPendingDraft = useLoggingSession((s) => s.discardPendingDraft);
  const registerWorkout = useLoggingSession((s) => s.registerWorkout);
  const catalogue = useLoggingSession((s) => s.catalogue);
  const undoStack = useLoggingSession((s) => s.undoStack);
  const initialize = useLoggingSession((s) => s.initialize);
  const reload = useLoggingSession((s) => s.reload);
  const setSessionDateTime = useLoggingSession((s) => s.setSessionDateTime);
  const renameSession = useLoggingSession((s) => s.renameSession);
  const addExerciseEntry = useLoggingSession((s) => s.addExerciseEntry);
  const addSet = useLoggingSession((s) => s.addSet);
  const updateSet = useLoggingSession((s) => s.updateSet);
  const lastAddedSetId = useLoggingSession((s) => s.lastAddedSetId);
  const clearLastAddedSetId = useLoggingSession((s) => s.clearLastAddedSetId);
  const searchExercises = useLoggingSession((s) => s.searchExercises);
  const createExercise = useLoggingSession((s) => s.createExercise);
  const updateExerciseTemplate = useLoggingSession(
    (s) => s.updateExerciseTemplate,
  );
  const renameExerciseWithCollisionCheck = useLoggingSession(
    (s) => s.renameExerciseWithCollisionCheck,
  );
  const suggestFreeTextLoads = useLoggingSession((s) => s.suggestFreeTextLoads);
  const addBlock = useLoggingSession((s) => s.addBlock);
  const renameBlock = useLoggingSession((s) => s.renameBlock);
  const reorderBlock = useLoggingSession((s) => s.reorderBlock);
  const reorderBlockExercise = useLoggingSession((s) => s.reorderBlockExercise);
  const moveExerciseAcrossBlocks = useLoggingSession(
    (s) => s.moveExerciseAcrossBlocks,
  );
  const deleteBlock = useLoggingSession((s) => s.deleteBlock);
  const deleteExerciseEntry = useLoggingSession((s) => s.deleteExerciseEntry);
  const deleteSet = useLoggingSession((s) => s.deleteSet);
  const undo = useLoggingSession((s) => s.undo);
  const history = useLoggingSession((s) => s.history);
  const undoLast = useLoggingSession((s) => s.undoLast);
  const recordExerciseEdit = useLoggingSession((s) => s.recordExerciseEdit);

  const [editingExercise, setEditingExercise] = useState<Exercise | undefined>(
    undefined,
  );
  // ADR-0020: "Log workout" is pinned to the bottom of the screen while the
  // user scrolls down, and slides away again on scroll up. `main` is the
  // element the button ends, so its bottom edge says whether the button's
  // natural place is already on screen.
  const [content, setContent] = useState<HTMLElement | null>(null);
  const logBar = useBottomBarVisibility(content);

  const { failed, retry } = useScreenLoad(initialize, { reload });

  // One-shot consumption: `lastAddedSetId` marks exactly one `.set-summary`
  // row (`set-summary--new` below) for the entrance animation. Left set
  // indefinitely, an unrelated remount of this same route — or a
  // delete-then-undo that restores a set under its original id — would
  // reapply that animation to a row that isn't actually new anymore.
  // The marked row's own `onAnimationEnd`
  // consumes it in the normal case (below) — no separate duration
  // constant to keep in sync with logging.css's `set-summary-enter`,
  // which would silently drift the moment either one changes. Reduced
  // motion never fires that animation at all, so it's consumed
  // immediately here instead.
  useEffect(() => {
    if (lastAddedSetId !== undefined && prefersReducedMotion()) {
      clearLastAddedSetId();
    }
  }, [lastAddedSetId, clearLastAddedSetId]);

  // If the OS preference flips to reduced-motion while the marked row's
  // entrance animation is already mid-flight, the CSS rule above cancels
  // that running animation outright — a cancelled animation never fires
  // `animationend`, so the row's own consumption (below) would otherwise
  // never run and `lastAddedSetId` would stay stuck.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches && useLoggingSession.getState().lastAddedSetId) {
        useLoggingSession.getState().clearLastAddedSetId();
      }
    };
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  // Unmounting (navigating away) before the marked row's own
  // `onAnimationEnd` fires must still consume the marker — otherwise a
  // later remount of this same route, before initialize() resolves, could
  // replay the animation for a row left over from a previous visit.
  // Empty deps deliberately: this must run only on true unmount, reading
  // whatever is live in the store at that moment, never on every
  // lastAddedSetId change (which would just be re-added a moment later).
  //
  // Known residual gap: a `SetRow` debounce timer
  // deliberately survives unmount (ADR-0007) and can fire *after* this
  // cleanup runs, re-setting `lastAddedSetId` for a set that was in fact
  // just committed on the previous visit. A remount before `initialize()`'s
  // own (synchronous, top-of-function) reset reaches the store can then
  // paint one frame with that stale marker applied before it's cleared.
  // Not fixed here: doing so needs the reset to happen before this
  // component's first paint rather than in an effect (which only runs
  // after it), and every way to do that reaches outside this component's
  // own render — e.g. a Zustand `set()` call during another component's
  // render — trading a one-frame, rarely-reachable animation glitch for a
  // real risk of state-update-during-render issues. Left as is.
  useEffect(() => {
    return () => {
      useLoggingSession.getState().clearLastAddedSetId();
    };
  }, []);

  if (!draft) {
    return (
      <main className="screen logging-screen" aria-label="Log a session">
        {failed && <LoadFailed onRetry={retry} />}
      </main>
    );
  }

  return (
    // `.app-shell__content > *` (app-shell.css) expects exactly one flex
    // child per screen and sizes it `flex: 1 0 auto` — this single wrapper
    // is that one child, so `LoggingShell`'s content column doesn't also
    // try to grow the header alongside `.logging-screen`
    // (that double-stretch made the header-less-than-full route
    // root taller than the viewport, producing a blank scroll region).
    // `.app-shell__content` itself is the only scroll container (see
    // `logging.css`'s comment on `.logging-screen__root`) — the header
    // just stays visually pinned via `position: sticky` as that one region
    // scrolls, rather than owning a second nested scrollbar of its own.
    <div className="logging-screen__root">
      {/* Matches `HeaderNav`'s own bar (`header-nav.css`) so the logging
          screen — the one screen with no `HeaderNav`, ADR-0009 — still
          reads as the same chrome as every other screen's header, rather
          than a visually distinct one-off. */}
      <header className="app-header">
        <Link
          to="/diary"
          className="icon-button icon-button--leading"
          aria-label="Back to diary"
        >
          <Icon name="arrow-left" size={24} />
        </Link>
        {/* ADR-0026: undoes the latest change to the session, step by
            step. The delete toasts sit at the bottom of the page, usually
            out of view. */}
        <UndoButton
          label={history.at(-1)?.label}
          onUndo={() => void undoLast()}
        />
      </header>
      <SaveFailureNotice />
      <main
        ref={setContent}
        className="screen logging-screen"
        aria-label="Log a session"
      >
        <div className="session-heading">
          <h1 className="session-heading__title">
            {pendingDraft ? (
              'New session'
            ) : (
              <EditableTitle
                text={draft.name ?? 'New session'}
                value={draft.name ?? ''}
                label="Workout name"
                onRename={(name) => void renameSession(name)}
              />
            )}
          </h1>
          <SessionDateTimeField
            value={draft.dateTime}
            onChange={(iso) => void setSessionDateTime(iso)}
          />
        </div>
        {failed && <LoadFailed onRetry={retry} />}
        {pendingDraft && (
          <div
            className="logging-screen__draft-banner"
            role="status"
            aria-label="Unregistered workout found"
          >
            <p>You have an unregistered workout from a previous visit.</p>
            <div className="logging-screen__draft-banner-actions">
              <button
                type="button"
                className="button button--primary"
                onClick={() => void recoverPendingDraft()}
              >
                Recover
              </button>
              <button
                type="button"
                className="button"
                onClick={() => void discardPendingDraft()}
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {editingExercise && (
          // Rename + tracked fields in one modal. No merge/delete here —
          // those rewrite history and the draft under the user, so they
          // stay on the Exercises screen.
          <ExerciseCataloguePanel
            key={editingExercise.id}
            exercise={editingExercise}
            catalogue={catalogue}
            hasHistory={false}
            search={searchExercises}
            onSave={async (newName, template) => {
              const result = await renameExerciseWithCollisionCheck(
                editingExercise.id,
                newName,
              );
              if (result.status === 'renamed') {
                let edit = editSinceOpened(editingExercise, result.exercise);
                try {
                  const written = await updateExerciseTemplate(
                    editingExercise.id,
                    template,
                  );
                  edit = editSinceOpened(
                    editingExercise,
                    result.exercise,
                    written,
                  );
                } finally {
                  // The rename has landed either way, so it stays undoable.
                  recordExerciseEdit(edit);
                }
              }
              return result;
            }}
            onClose={() => setEditingExercise(undefined)}
          />
        )}

        <SessionBlocks
          blocks={draft.blocks}
          catalogue={catalogue}
          search={searchExercises}
          // FR-028: nothing can be added while a pendingDraft is unresolved,
          // not even to the default seeded block (ADR-0011).
          canAddExercises={!pendingDraft}
          suggestFreeTextLoads={suggestFreeTextLoads}
          actions={{
            moveBlock: (from, to) => void reorderBlock(from, to),
            renameBlock: (blockId, name) => void renameBlock(blockId, name),
            deleteBlock: (blockId) => void deleteBlock(blockId),
            addExercise: (blockId, exerciseId) =>
              void addExerciseEntry(exerciseId, blockId),
            createExercise: async (blockId, name) => {
              const exercise = await createExercise({ canonicalName: name });
              await addExerciseEntry(exercise.id, blockId);
            },
            editExercise: setEditingExercise,
            moveExerciseWithinBlock: (blockId, from, to) =>
              void reorderBlockExercise(blockId, from, to),
            moveExerciseToBlock: (fromBlockId, entryId, toBlockId) =>
              void moveExerciseAcrossBlocks(fromBlockId, entryId, toBlockId),
            deleteExercise: (blockId, entryId) =>
              void deleteExerciseEntry(blockId, entryId),
            addSet: (_blockId, entryId, input) => void addSet(entryId, input),
            updateSet: (_blockId, entryId, setId, input) =>
              void updateSet(entryId, setId, input),
            deleteSet: (blockId, entryId, setId) =>
              void deleteSet(blockId, entryId, setId),
          }}
          newestSetId={lastAddedSetId}
          onNewestSetAnimationEnd={(setId) => {
            // Only the row the marker is on may clear it: a second set can
            // land before an earlier row's animation ends.
            if (useLoggingSession.getState().lastAddedSetId === setId) {
              clearLastAddedSetId();
            }
          }}
        />

        <div aria-live="polite">
          {undoStack.map((entry) => (
            <UndoToast
              key={entry.id}
              message={UNDO_MESSAGES[entry.kind]}
              expiresAt={entry.expiresAt}
              onUndo={() => void undo(entry.id)}
            />
          ))}
        </div>

        {!pendingDraft && (
          <button
            type="button"
            className="button button--icon-label"
            onClick={() => void addBlock(undefined, 'straightSets')}
          >
            <Icon name="plus" />
            Add block
          </button>
        )}

        <button
          type="button"
          className={`button button--primary logging-screen__log-button${logBar.floating ? ' logging-screen__log-button--floating' : ''}${logBar.hidden ? ' logging-screen__log-button--hidden' : ''}`}
          onFocus={logBar.reveal}
          disabled={!!pendingDraft || !draftHasContent(draft)}
          onClick={(event) => {
            // Measured before saving: the button is gone afterwards.
            const button = event.currentTarget.getBoundingClientRect();
            void (async () => {
              // If not, the workout is still here, and so is the message.
              if (!(await registerWorkout())) return;
              const session = useLoggingSession.getState();
              if (session.justRegisteredWorkout) {
                celebrate(
                  {
                    x: button.left + button.width / 2,
                    y: button.top + button.height / 2,
                  },
                  'Session saved',
                );
                session.clearJustRegisteredWorkout();
              }
              navigate('/diary');
            })();
          }}
        >
          Log workout
        </button>
      </main>
    </div>
  );
}
