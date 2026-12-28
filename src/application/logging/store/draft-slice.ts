/** Editing the workout on the form, the pending draft, and logging it. */

import { registerWorkout as registerWorkoutUseCase } from '@/application/logging/use-cases';
import {
  addExerciseEntry as addExerciseEntryToDraft,
  addSet as addSetToDraft,
  updateSet as updateSetInDraft,
  findBlockIdForEntry,
  addBlock as addBlockToDraft,
  renameDraft,
  renameBlock as renameBlockInDraft,
  reorderBlock as reorderBlockInDraft,
  reorderBlockExercise as reorderBlockExerciseInDraft,
  moveExerciseAcrossBlocks as moveExerciseAcrossBlocksInDraft,
  draftHasContent,
} from '@/application/logging/draft';
import type { GetState, LoggingSessionState, SetState } from './state';
import type { Persistence } from './persistence';

export function createDraftSlice(
  set: SetState,
  get: GetState,
  persistence: Persistence,
): Pick<
  LoggingSessionState,
  | 'clearJustRegisteredWorkout'
  | 'recoverPendingDraft'
  | 'discardPendingDraft'
  | 'retrySave'
  | 'registerWorkout'
  | 'clearLastAddedSetId'
  | 'renameSession'
  | 'setSessionDateTime'
  | 'addExerciseEntry'
  | 'addSet'
  | 'updateSet'
  | 'addBlock'
  | 'renameBlock'
  | 'reorderBlock'
  | 'reorderBlockExercise'
  | 'moveExerciseAcrossBlocks'
> {
  const { enqueueDraftOp, saveDraftOrReport, persistDraft, commit } =
    persistence;

  return {
    clearJustRegisteredWorkout: () => set({ justRegisteredWorkout: false }),

    // `recoverPendingDraft`/`discardPendingDraft` both go through
    // `enqueueDraftOp` and re-check `pendingDraft`'s identity once their
    // turn comes up: whichever the user actually clicked first wins that
    // race and clears `pendingDraft`, so the other sees it already gone
    // and no-ops, instead of both racing to act on the same banner
    // — e.g. Discard's `storage.discardDraft()`
    // can no longer land *after* Recover has already adopted that same
    // draft as the active one and moved on.
    recoverPendingDraft: async () => {
      const target = get().pendingDraft;
      if (!target) return;
      await enqueueDraftOp(async () => {
        if (get().pendingDraft !== target) return;
        set({ draft: target, pendingDraft: undefined, history: [] });
      });
    },

    discardPendingDraft: async () => {
      const { storage } = get();
      const target = get().pendingDraft;
      if (!storage || !target) return;
      await saveDraftOrReport('discard', async () => {
        if (get().pendingDraft !== target) return;
        await storage.discardDraft();
        set({ pendingDraft: undefined });
      });
    },

    retrySave: async () => {
      const { storage, draft } = get();
      if (!storage || !draft) return;
      await persistDraft(storage, draft);
    },

    // Queued behind any outstanding draft write (`persistDraft` uses the
    // same `enqueueDraftOp`), so an older `addSet`/`addBlock` save already
    // in flight is guaranteed to land *before* this reads/clears the
    // draft — never after, which would otherwise resurrect the just-
    // registered workout in storage. The
    // identity re-check once this call's turn comes up also makes a
    // double-tap safe: the second call's `current` is the same draft
    // object as the first's, but by the time its turn arrives `draft` has
    // already moved on to the fresh one the first call produced, so it
    // no-ops instead of registering the same content twice.
    registerWorkout: async () => {
      const { storage, draft: current } = get();
      if (!storage || !current || !draftHasContent(current)) return false;
      let registered = false;
      await saveDraftOrReport('workout', async () => {
        if (get().draft !== current) return;
        const { draft: fresh } = await registerWorkoutUseCase(storage, current);
        const status = await storage.getStorageStatus();
        set({
          draft: fresh,
          pendingDraft: undefined,
          history: [],
          undoStack: [],
          justRegisteredWorkout: !(
            status.kind === 'file-system' && status.unsavedChanges
          ),
        });
        registered = true;
      });
      return registered;
    },

    clearLastAddedSetId: () => set({ lastAddedSetId: undefined }),

    renameSession: async (name) => {
      const { storage, draft: current, pendingDraft } = get();
      if (!storage || !current || pendingDraft) return;
      await commit(storage, current, renameDraft(current, name), {
        label: 'Workout renamed',
      });
    },

    setSessionDateTime: async (iso) => {
      const { storage, draft: current } = get();
      if (!storage || !current) return;
      await commit(
        storage,
        current,
        { ...current, dateTime: iso },
        { label: 'Date changed', coalesceKey: 'dateTime' },
      );
    },

    addExerciseEntry: async (exerciseId, blockId) => {
      const { storage, draft: current, pendingDraft } = get();
      if (!storage || !current || pendingDraft) return;
      await commit(
        storage,
        current,
        addExerciseEntryToDraft(current, exerciseId, blockId),
        { label: 'Exercise added' },
      );
    },

    addSet: async (entryId, input) => {
      const { storage, draft: current, pendingDraft, lastConfirmedAt } = get();
      if (!storage || !current || pendingDraft) return;
      const blockId = findBlockIdForEntry(current, entryId);
      if (!blockId) return; // entry no longer exists — nothing to commit to
      const nowMs = Date.now();
      const lastConfirmedAtMs = lastConfirmedAt[entryId];
      const result = addSetToDraft(
        current,
        blockId,
        entryId,
        input,
        nowMs,
        lastConfirmedAtMs,
      );
      if (result === current) return; // FR-025: debounced no-op

      // `addSetToDraft` always appends, so the new set is whichever one is
      // now last on this entry — used to animate only the set that was
      // actually just added (`logging.css`'s `.set-summary--new`), not
      // every historical row `LoggingScreen` happens to remount alongside it.
      const committedEntry = result.blocks
        .find((b) => b.id === blockId)
        ?.exercises.find((e) => e.id === entryId);
      const newSetId = committedEntry?.sets.at(-1)?.id;

      await commit(
        storage,
        current,
        result,
        { label: 'Set added' },
        {
          lastConfirmedAt: { ...lastConfirmedAt, [entryId]: nowMs },
          lastAddedSetId: newSetId,
        },
      );
    },

    updateSet: async (entryId, setId, input) => {
      const { storage, draft: current, pendingDraft } = get();
      if (!storage || !current || pendingDraft) return;
      const blockId = findBlockIdForEntry(current, entryId);
      if (!blockId) return; // entry no longer exists — nothing to update
      const result = updateSetInDraft(current, blockId, entryId, setId, input);
      if (result === current) return; // setId didn't resolve — no-op

      await commit(storage, current, result, { label: 'Set edited' });
    },

    addBlock: async (name, type) => {
      const { storage, draft: current, pendingDraft } = get();
      if (!storage || !current || pendingDraft) return;
      await commit(storage, current, addBlockToDraft(current, name, type), {
        label: 'Block added',
      });
    },

    renameBlock: async (blockId, name) => {
      const { storage, draft: current } = get();
      if (!storage || !current) return;
      await commit(
        storage,
        current,
        renameBlockInDraft(current, blockId, name),
        { label: 'Block renamed' },
      );
    },

    reorderBlock: async (fromIndex, toIndex) => {
      const { storage, draft: current } = get();
      if (!storage || !current) return;
      await commit(
        storage,
        current,
        reorderBlockInDraft(current, fromIndex, toIndex),
        { label: 'Block moved' },
      );
    },

    reorderBlockExercise: async (blockId, fromIndex, toIndex) => {
      const { storage, draft: current } = get();
      if (!storage || !current) return;
      await commit(
        storage,
        current,
        reorderBlockExerciseInDraft(current, blockId, fromIndex, toIndex),
        { label: 'Exercise moved' },
      );
    },

    moveExerciseAcrossBlocks: async (
      fromBlockId,
      entryId,
      toBlockId,
      toIndex,
    ) => {
      const { storage, draft: current, lastAddedSetId } = get();
      if (!storage || !current) return;
      const changed = moveExerciseAcrossBlocksInDraft(
        current,
        fromBlockId,
        entryId,
        toBlockId,
        toIndex,
      );
      // Moving an entry to a different block remounts its set rows under a
      // new `BlockCard` — a different parent, even with the same `key` —
      // so if the marked "just added" set lives in this entry, that remount
      // would replay its entrance animation even though nothing was
      // actually just logged.
      const movedEntryHadMarkedSet =
        lastAddedSetId !== undefined &&
        (current.blocks
          .find((block) => block.id === fromBlockId)
          ?.exercises.find((entry) => entry.id === entryId)
          ?.sets.some((s) => s.id === lastAddedSetId) ??
          false);
      await commit(
        storage,
        current,
        changed,
        { label: 'Exercise moved' },
        movedEntryHadMarkedSet ? { lastAddedSetId: undefined } : {},
      );
    },
  };
}
