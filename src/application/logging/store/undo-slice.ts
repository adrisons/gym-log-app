/** Deleting, the 5-second undo toasts and the change history (ADR-0026). */

import {
  deleteBlock as deleteBlockFromDraft,
  deleteExerciseEntry as deleteExerciseEntryFromDraft,
  deleteSet as deleteSetFromDraft,
} from '@/application/logging/draft';
import type { DeleteResult } from '@/application/logging/draft';
import type { LoggingDraft } from '@/application/ports/storage-port';
import {
  recordChange,
  sameContent,
} from '@/application/logging/session-history';
import { touch } from './persistence';
import type { GetState, LoggingSessionState, SetState } from './state';
import type { Persistence } from './persistence';

const DELETE_LABELS = {
  block: 'Block deleted',
  exerciseEntry: 'Exercise deleted',
  set: 'Set deleted',
} as const;

export function createUndoSlice(
  set: SetState,
  get: GetState,
  persistence: Persistence,
): Pick<
  LoggingSessionState,
  | 'deleteBlock'
  | 'deleteExerciseEntry'
  | 'deleteSet'
  | 'undo'
  | 'undoLast'
  | 'recordExerciseEdit'
> {
  const { persistDraft, saveOrReport } = persistence;

  /**
   * Shared by `deleteBlock`/`deleteExerciseEntry`/`deleteSet`: applies the
   * draft change immediately (Principle II — never held pending), persists
   * it, pushes the resulting `UndoEntry`, and schedules its own removal
   * from `undoStack` once its 5-second window elapses (FR-004/FR-023).
   */
  const applyDelete = async (
    operation: (draft: LoggingDraft) => DeleteResult,
  ): Promise<void> => {
    const { storage, draft: current, lastAddedSetId } = get();
    if (!storage || !current) return;
    const { draft: updated, undo: undoEntry } = operation(current);
    if (updated === current) return; // id didn't resolve — noopUndo, nothing to push
    const touched = touch(updated);
    // If the set this delete just removed was the one-shot "just added"
    // marker, clear it here — otherwise undoing this same delete restores
    // a set with that id and replays its entrance animation, even though
    // it's no longer the set that was actually just logged.
    const markedSetStillPresent =
      lastAddedSetId === undefined ||
      touched.blocks.some((block) =>
        block.exercises.some((entry) =>
          entry.sets.some((s) => s.id === lastAddedSetId),
        ),
      );
    set((state) => ({
      draft: touched,
      undoStack: [...state.undoStack, undoEntry],
      history: recordChange(state.history, current, updated, {
        label: DELETE_LABELS[undoEntry.kind],
        deleteId: undoEntry.id,
      }),
      ...(markedSetStillPresent ? {} : { lastAddedSetId: undefined }),
    }));
    await persistDraft(storage, touched);
    setTimeout(
      () => {
        set((state) => ({
          undoStack: state.undoStack.filter((e) => e.id !== undoEntry.id),
        }));
      },
      Math.max(0, undoEntry.expiresAt - Date.now()),
    );
  };

  return {
    deleteBlock: async (blockId) => {
      await applyDelete((draft) => deleteBlockFromDraft(draft, blockId));
    },

    deleteExerciseEntry: async (blockId, entryId) => {
      await applyDelete((draft) =>
        deleteExerciseEntryFromDraft(draft, blockId, entryId),
      );
    },

    deleteSet: async (blockId, entryId, setId) => {
      await applyDelete((draft) =>
        deleteSetFromDraft(draft, blockId, entryId, setId),
      );
    },

    undo: async (id) => {
      const { storage, draft: current, undoStack } = get();
      const entry = undoStack.find((e) => e.id === id);
      if (!storage || !current || !entry) return;
      const changed = entry.restore(current);
      const restored = touch(changed);
      set((state) => ({
        draft: restored,
        undoStack: state.undoStack.filter((e) => e.id !== id),
        // Undoing the latest change just drops its step. Restoring an
        // older delete is a change of its own, so later steps stay true.
        history:
          state.history.at(-1)?.deleteId === id
            ? state.history.slice(0, -1)
            : recordChange(state.history, current, changed, {
                label: 'Delete undone',
              }),
      }));
      await persistDraft(storage, restored);
    },

    undoLast: async () => {
      const { storage, draft: current, history } = get();
      const step = history.at(-1);
      if (!storage || !current || !step) return;
      const rest = history.slice(0, -1);
      if (step.kind === 'exercise') {
        set({ history: rest });
        await saveOrReport('exercise', async () => {
          try {
            await get().restoreExercise(step);
          } catch (error) {
            // Undo tries this step again, not the one before it.
            set((state) => ({ history: [...state.history, step] }));
            throw error;
          }
        });
        return;
      }
      const restored = touch(step.before);
      set((state) => ({
        history: rest,
        draft: restored,
        // Its toast would restore the same thing a second time.
        undoStack: state.undoStack.filter((e) => e.id !== step.deleteId),
        lastAddedSetId: undefined,
        // Re-adding what was just undone is not a double tap (FR-025).
        lastConfirmedAt: {},
      }));
      await persistDraft(storage, restored);
    },

    recordExerciseEdit: (edit) => {
      if (sameContent(edit.before, edit.after)) return;
      set((state) => ({
        history: [
          ...state.history,
          { kind: 'exercise', label: 'Exercise edited', ...edit },
        ],
      }));
    },
  };
}
