/**
 * FR-004/005: a past session's full detail, editable after the fact.
 * Reuses spec 001's own block/exercise-entry/set-row components — see
 * `application/diary/session-editing.ts`'s doc comment for the exact
 * editable surface. Every change is one step in a history the header's Undo
 * button walks back (ADR-0026).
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
 * particular session's edit history (Copilot review, PR #42).
 *
 * Unsaved edits (`editable` differing from what was loaded) make
 * `backGuard` below ask for confirmation before the navbar's own back arrow
 * (reachable from anywhere on this screen, unlike "Discard changes") would
 * otherwise silently drop them (Copilot review, PR #42).
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams } from 'react-router-dom';
import { requireStorage } from '@/application/storage-access';
import { useLoggingSession } from '@/application/logging/logging-store';
import {
  editableToSession,
  newEditableItemId,
  sessionToEditable,
  withSessionName,
} from '@/application/diary/session-editing';
import type { EditableSession } from '@/application/diary/session-editing';
import {
  recordChange,
  sameContent,
} from '@/application/logging/session-history';
import type { HistoryStep } from '@/application/logging/session-history';
import { searchExercises } from '@/application/search/exercise-search';
import { toBlockViewModel } from '@/application/logging/view-models';
import { useSettingsStore } from '@/application/settings-store';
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
import { deleteSessionsWithUndo } from '@/application/diary/diary-bulk-delete';
import { BlockCard } from '../logging/block-card';
import { ExerciseEntryCard } from '../logging/exercise-entry-card';
import { ExerciseSetList } from '../logging/exercise-set-list';
import { AddExerciseControl } from '../logging/add-exercise-control';
import { ExerciseCataloguePanel } from '../logging/exercise-catalogue-panel';
import { UndoButton } from '../logging/undo-button';
import { SessionActionsMenu } from './session-actions-menu';
import { UnsavedChangesDialog } from './unsaved-changes-dialog';
import './diary.css';

export function SessionDetailScreen() {
  const navigate = useNavigate();
  const { sessionId } = useParams<{ sessionId: string }>();
  // Routed through the logging store's own action, not the bare use-case
  // directly: LoggingScreen reads its exercise templates from
  // `useLoggingSession.catalogue`, an independent in-memory copy that
  // survives navigation — bypassing it here would leave that store
  // showing the old template (and its set-entry controls) until its next
  // `initialize()`, long enough for a quick set entry there under
  // controls the user just changed on this screen.
  const updateExerciseTemplateInSession = useLoggingSession(
    (s) => s.updateExerciseTemplate,
  );
  // Same reasoning as above: creating an exercise here must also land in
  // useLoggingSession.catalogue, or a stale search on LoggingScreen could
  // miss the new exercise or offer to create a duplicate of it.
  const createExerciseInSession = useLoggingSession((s) => s.createExercise);
  const [original, setOriginal] = useState<Session | undefined>(undefined);
  // The edits and their undo history change together, in one state, so
  // every updater stays pure.
  const [edits, setEdits] = useState<
    | {
        loaded: EditableSession;
        editable: EditableSession;
        history: HistoryStep<EditableSession>[];
      }
    | undefined
  >(undefined);
  const editable = edits?.editable;
  const lastStep = edits?.history.at(-1);
  const restoreExercise = useLoggingSession((s) => s.restoreExercise);
  const [catalogue, setCatalogue] = useState<Exercise[]>([]);
  const settings = useSettingsStore((s) => s.settings);
  const renameExerciseInSession = useLoggingSession(
    (s) => s.renameExerciseWithCollisionCheck,
  );
  const [editingExercise, setEditingExercise] = useState<Exercise | undefined>(
    undefined,
  );
  const [saving, setSaving] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  // ADR-0020: the Save/Discard bar is pinned while scrolling down.
  const [content, setContent] = useState<HTMLElement | null>(null);
  const actionsBar = useBottomBarVisibility(content);
  const [saveError, setSaveError] = useState(false);
  const isDirty = () =>
    edits !== undefined && !sameContent(edits.loaded, edits.editable);
  // Every in-flight `createExerciseInSession` call (the two `onCreateExercise`
  // handlers below) — gates "Save session" shut while any is pending, so a
  // quick tap can't serialize `editable` from *before* that call's own
  // `addExerciseToBlock` lands, silently dropping the new entry (Copilot
  // review, PR #42).
  const [pendingCreates, setPendingCreates] = useState(0);

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  // ADR-0019: the app menu is replaced by this screen's own "⋮" workout
  // menu, portalled into the header's slot.
  const headerActionsSlot = useScreenHeaderActions();

  useSetScreenTitle(
    editable
      ? (editable.name ?? formatDiaryDate(editable.dateTime))
      : 'Session',
    '/diary',
    () => {
      // Unsaved edits: hold the navigation and offer Save / Discard /
      // Keep editing instead of a bare confirm that could only discard.
      if (!isDirty()) return true;
      setLeaveDialogOpen(true);
      return false;
    },
  );

  useEffect(() => {
    if (!sessionId) return;
    void (async () => {
      const storage = requireStorage();
      const [session, exercises] = await Promise.all([
        storage.getSession(sessionId as SessionId),
        storage.listExercises(),
      ]);
      if (session) {
        const loaded = sessionToEditable(session);
        setOriginal(session);
        setEdits({ loaded, editable: loaded, history: [] });
      }
      setCatalogue(exercises);
    })();
  }, [sessionId]);

  const handleSave = () => {
    if (!editable || !original || pendingCreates > 0) return;
    setSaving(true);
    setSaveError(false);
    void requireStorage()
      .saveSession(editableToSession(editable, original))
      .then(() => {
        navigate('/diary');
      })
      .catch((error: unknown) => {
        console.error('Failed to save session', error);
        setSaving(false);
        setSaveError(true);
      });
  };

  const handleDelete = () => {
    if (!original || deleting) return;
    if (
      !window.confirm(
        'Delete this workout? This permanently removes it from your diary.',
      )
    ) {
      return;
    }
    setDeleting(true);
    setDeleteError(false);
    void deleteSessionsWithUndo(requireStorage(), [original]).settled.then(
      (outcome) => {
        if (outcome.failures.length > 0) {
          setDeleting(false);
          setDeleteError(true);
          return;
        }
        navigate('/diary');
      },
    );
  };

  const handleDiscard = () => {
    if (
      isDirty() &&
      !window.confirm('Discard your unsaved changes to this session?')
    ) {
      return;
    }
    navigate('/diary');
  };

  // Takes an updater, not a next value: every call site (including the
  // async onCreateExercise handlers below) can run after an `await`, by
  // which point a *different* edit may already have landed — updating
  // from a `next` object built off the render-time `editable` closure
  // would silently overwrite that intervening edit. `setEditable`'s
  // functional form always receives the true latest state, so `update`
  // always runs against it. The updater stays pure (no `saveSession` side
  // effect inside it, unlike an earlier version of this function) —
  // React may invoke a `setState` updater more than once for the same
  // commit (StrictMode's own impurity check among other reasons), and a
  // side effect inside one would fire that many times.
  const persist = (
    label: string,
    update: (current: EditableSession) => EditableSession,
  ) => {
    setEdits((current) => {
      if (!current) return current;
      const next = update(current.editable);
      return {
        ...current,
        editable: next,
        history: recordChange(current.history, current.editable, next, {
          label,
        }),
      };
    });
  };

  const undoLast = () => {
    if (!edits || !lastStep) return;
    const history = edits.history.slice(0, -1);
    if (lastStep.kind === 'session') {
      setEdits({ ...edits, editable: lastStep.before, history });
      return;
    }
    setEdits({ ...edits, history });
    void restoreExercise(lastStep.before)
      .then((restored) => {
        setCatalogue((current) =>
          current.map((exercise) =>
            exercise.id === restored.id ? restored : exercise,
          ),
        );
      })
      .catch((error: unknown) => {
        console.error('Failed to undo an exercise edit', error);
        // Back where it was, so it can be tried again.
        setEdits((current) =>
          current
            ? {
                ...current,
                history: [
                  ...current.history.slice(0, history.length),
                  lastStep,
                  ...current.history.slice(history.length),
                ],
              }
            : current,
        );
      });
  };

  const recordExerciseEdit = (before: Exercise) => {
    setEdits((current) =>
      current
        ? {
            ...current,
            history: [
              ...current.history,
              { kind: 'exercise', label: 'Exercise edited', before },
            ],
          }
        : current,
    );
  };

  const addExerciseToBlock = (blockId: string, exerciseId: Exercise['id']) => {
    persist('Exercise added', (current) => ({
      ...current,
      blocks: current.blocks.map((b) =>
        b.id === blockId
          ? {
              ...b,
              exercises: [
                ...b.exercises,
                {
                  id: newEditableItemId(),
                  exerciseId,
                  notes: '',
                  sets: [],
                },
              ],
            }
          : b,
      ),
    }));
  };

  const moveBlock = (fromIndex: number, toIndex: number) => {
    persist('Block moved', (current) => {
      const blocks = [...current.blocks];
      const [moved] = blocks.splice(fromIndex, 1);
      if (!moved) return current;
      blocks.splice(toIndex, 0, moved);
      return { ...current, blocks };
    });
  };

  const moveExerciseWithinBlock = (
    blockId: string,
    fromIndex: number,
    toIndex: number,
  ) => {
    persist('Exercise moved', (current) => ({
      ...current,
      blocks: current.blocks.map((b) => {
        if (b.id !== blockId) return b;
        const exercises = [...b.exercises];
        const [moved] = exercises.splice(fromIndex, 1);
        if (!moved) return b;
        exercises.splice(toIndex, 0, moved);
        return { ...b, exercises };
      }),
    }));
  };

  const moveExerciseAcrossBlocks = (
    fromBlockId: string,
    entryId: string,
    toBlockId: string,
  ) => {
    persist('Exercise moved', (current) => {
      const fromBlock = current.blocks.find((b) => b.id === fromBlockId);
      const entry = fromBlock?.exercises.find((e) => e.id === entryId);
      if (!entry) return current;
      return {
        ...current,
        blocks: current.blocks.map((b) => {
          if (b.id === fromBlockId) {
            return {
              ...b,
              exercises: b.exercises.filter((e) => e.id !== entryId),
            };
          }
          if (b.id === toBlockId) {
            return { ...b, exercises: [...b.exercises, entry] };
          }
          return b;
        }),
      };
    });
  };

  if (!sessionId) {
    return null;
  }

  if (!editable || !original) {
    return (
      <main className="screen session-detail-screen" aria-label="Session" />
    );
  }

  return (
    <main
      ref={setContent}
      className="screen session-detail-screen"
      aria-label="Session detail"
    >
      {leaveDialogOpen && (
        <UnsavedChangesDialog
          busy={saving || pendingCreates > 0}
          onSave={() => {
            setLeaveDialogOpen(false);
            handleSave();
          }}
          onDiscard={() => navigate('/diary')}
          onKeepEditing={() => setLeaveDialogOpen(false)}
        />
      )}
      {headerActionsSlot &&
        createPortal(
          <>
            <UndoButton
              label={lastStep?.label}
              busy={saving || deleting}
              onUndo={undoLast}
            />
            <SessionActionsMenu
              name={editable.name}
              busy={saving || deleting}
              onRename={(name) =>
                persist('Workout renamed', (current) =>
                  withSessionName(current, name),
                )
              }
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
          hasHistory={false}
          search={(query) => searchExercises(query, catalogue)}
          onSave={async (newName, template) => {
            // Unlike LoggingScreen, this screen keeps its own separate
            // `catalogue` copy alongside the logging store's — awaits the
            // storage-backed actions first and only echoes the result into
            // that local copy on success, so a storage failure never
            // leaves this screen showing/recording against an unsaved
            // name or template (the panel just stays open instead).
            const result = await renameExerciseInSession(
              editingExercise.id,
              newName,
            );
            if (result.status === 'renamed') {
              const after = { ...result.exercise, ...template };
              try {
                await updateExerciseTemplateInSession(
                  editingExercise.id,
                  template,
                );
              } catch (error) {
                // The rename has landed, so it stays undoable.
                if (!sameContent(editingExercise, result.exercise)) {
                  recordExerciseEdit(editingExercise);
                }
                // A retry starts from the renamed exercise.
                setEditingExercise(result.exercise);
                setCatalogue((current) =>
                  current.map((exercise) =>
                    exercise.id === result.exercise.id
                      ? result.exercise
                      : exercise,
                  ),
                );
                throw error;
              }
              if (!sameContent(editingExercise, after)) {
                recordExerciseEdit(editingExercise);
              }
              setCatalogue((current) =>
                current.map((exercise) =>
                  exercise.id === editingExercise.id ? after : exercise,
                ),
              );
            }
            return result;
          }}
          onClose={() => setEditingExercise(undefined)}
        />
      )}

      {editable.blocks.map((block, blockIndex) => {
        const blockVm = toBlockViewModel(block, blockIndex, catalogue);
        const otherBlocks = editable.blocks
          .filter((b) => b.id !== block.id)
          .map((b) =>
            toBlockViewModel(
              b,
              editable.blocks.findIndex((x) => x.id === b.id),
              catalogue,
            ),
          )
          .map((vm) => ({ id: vm.id, displayName: vm.displayName }));

        return (
          <BlockCard
            key={block.id}
            displayName={blockVm.displayName}
            hasName={block.name !== undefined}
            subtitle={`${block.exercises.length} exercise${block.exercises.length === 1 ? '' : 's'}`}
            canMoveUp={blockIndex > 0}
            canMoveDown={blockIndex < editable.blocks.length - 1}
            onMoveUp={() => moveBlock(blockIndex, blockIndex - 1)}
            onMoveDown={() => moveBlock(blockIndex, blockIndex + 1)}
            onRename={(name) =>
              persist('Block renamed', (editable) => ({
                ...editable,
                blocks: editable.blocks.map((b) => {
                  if (b.id !== block.id) return b;
                  const renamed = { ...b };
                  if (name === undefined) delete renamed.name;
                  else renamed.name = name;
                  return renamed;
                }),
              }))
            }
            onDelete={() =>
              persist('Block deleted', (editable) => ({
                ...editable,
                blocks: editable.blocks.filter((b) => b.id !== block.id),
              }))
            }
            footer={
              <AddExerciseControl
                buttonLabel="Add exercise to block"
                fieldLabel={`Add exercise to ${blockVm.displayName}`}
                search={(query) => searchExercises(query, catalogue)}
                onSelectExercise={(exercise) =>
                  addExerciseToBlock(block.id, exercise.id)
                }
                onCreateExercise={(name) => {
                  setPendingCreates((n) => n + 1);
                  void (async () => {
                    try {
                      const exercise = await createExerciseInSession({
                        canonicalName: name,
                      });
                      setCatalogue((current) => [...current, exercise]);
                      addExerciseToBlock(block.id, exercise.id);
                    } finally {
                      setPendingCreates((n) => n - 1);
                    }
                  })();
                }}
              />
            }
          >
            {block.exercises.map((entry, entryIndex) => {
              const entryVm = blockVm.entries[entryIndex]!;
              const exercise = catalogue.find((e) => e.id === entry.exerciseId);
              return (
                <div key={entry.id}>
                  <ExerciseEntryCard
                    exerciseName={entryVm.exerciseName}
                    canMoveUp={entryIndex > 0}
                    canMoveDown={entryIndex < block.exercises.length - 1}
                    onMoveUp={() =>
                      moveExerciseWithinBlock(
                        block.id,
                        entryIndex,
                        entryIndex - 1,
                      )
                    }
                    onMoveDown={() =>
                      moveExerciseWithinBlock(
                        block.id,
                        entryIndex,
                        entryIndex + 1,
                      )
                    }
                    otherBlocks={otherBlocks}
                    onMoveToBlock={(toBlockId) =>
                      moveExerciseAcrossBlocks(block.id, entry.id, toBlockId)
                    }
                    onEditExercise={
                      exercise ? () => setEditingExercise(exercise) : undefined
                    }
                    onDelete={() =>
                      persist('Exercise deleted', (editable) => ({
                        ...editable,
                        blocks: editable.blocks.map((b) =>
                          b.id === block.id
                            ? {
                                ...b,
                                exercises: b.exercises.filter(
                                  (e) => e.id !== entry.id,
                                ),
                              }
                            : b,
                        ),
                      }))
                    }
                  >
                    <ExerciseSetList
                      sets={entry.sets}
                      loadKind={exercise?.defaultLoadType ?? 'none'}
                      volumeKind={exercise?.defaultVolumeKind ?? 'reps'}
                      trackEffort={exercise?.trackEffort ?? false}
                      freeTextSuggestions={[]}
                      prefill={undefined}
                      unit={settings.defaultUnit}
                      quickIncrements={settings.quickIncrements}
                      onAddSet={(input) =>
                        persist('Set added', (editable) => ({
                          ...editable,
                          blocks: editable.blocks.map((b) =>
                            b.id === block.id
                              ? {
                                  ...b,
                                  exercises: b.exercises.map((e) =>
                                    e.id === entry.id
                                      ? {
                                          ...e,
                                          sets: [
                                            ...e.sets,
                                            {
                                              id: newEditableItemId(),
                                              ...(input.volume !== undefined
                                                ? { volume: input.volume }
                                                : {}),
                                              load: input.load,
                                              ...(input.effort !== undefined
                                                ? { effort: input.effort }
                                                : {}),
                                              setKind: input.setKind,
                                              completed: true,
                                            },
                                          ],
                                        }
                                      : e,
                                  ),
                                }
                              : b,
                          ),
                        }))
                      }
                      onUpdateSet={(setId, input) =>
                        persist('Set edited', (editable) => ({
                          ...editable,
                          blocks: editable.blocks.map((b) =>
                            b.id === block.id
                              ? {
                                  ...b,
                                  exercises: b.exercises.map((e) =>
                                    e.id === entry.id
                                      ? {
                                          ...e,
                                          // FR-029's editable surface is
                                          // load/volume/effort only —
                                          // `setKind`/`completed` are kept
                                          // from `s` itself, not taken
                                          // from `input` (which always
                                          // carries the add-form's fixed
                                          // `setKind: 'working'`), so
                                          // correcting e.g. a warm-up set's
                                          // weight doesn't silently turn it
                                          // into a completed working set.
                                          sets: e.sets.map((s) =>
                                            s.id === setId
                                              ? {
                                                  id: setId,
                                                  ...(input.volume !== undefined
                                                    ? { volume: input.volume }
                                                    : {}),
                                                  load: input.load,
                                                  ...(input.effort !== undefined
                                                    ? { effort: input.effort }
                                                    : {}),
                                                  setKind: s.setKind,
                                                  completed: s.completed,
                                                }
                                              : s,
                                          ),
                                        }
                                      : e,
                                  ),
                                }
                              : b,
                          ),
                        }))
                      }
                      onDeleteSet={(setId) =>
                        persist('Set deleted', (editable) => ({
                          ...editable,
                          blocks: editable.blocks.map((b) =>
                            b.id === block.id
                              ? {
                                  ...b,
                                  exercises: b.exercises.map((e) =>
                                    e.id === entry.id
                                      ? {
                                          ...e,
                                          sets: e.sets.filter(
                                            (s) => s.id !== setId,
                                          ),
                                        }
                                      : e,
                                  ),
                                }
                              : b,
                          ),
                        }))
                      }
                    />
                  </ExerciseEntryCard>
                </div>
              );
            })}
          </BlockCard>
        );
      })}

      <button
        type="button"
        className="button button--icon-label"
        onClick={() =>
          persist('Block added', (editable) => ({
            ...editable,
            blocks: [
              ...editable.blocks,
              { id: newEditableItemId(), type: 'straightSets', exercises: [] },
            ],
          }))
        }
      >
        <Icon name="plus" />
        Add block
      </button>

      {saveError && (
        <p className="session-detail-screen__save-error" role="alert">
          Couldn&apos;t save your changes — check your connection and try again.
          Nothing here has been lost.
        </p>
      )}

      {deleteError && (
        <p className="session-detail-screen__save-error" role="alert">
          Couldn&apos;t delete this workout — try again. Nothing was removed.
        </p>
      )}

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
    </main>
  );
}
