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
  createDraft,
} from '@/application/logging/draft';
import { newId } from '@/shared/id';
import { restoreNamedExercises } from '@/application/logging/restore-exercises';
import { isConflict, isOutOfSpace } from '@/application/errors';
import { repointReplaced } from '@/application/logging/exercise-references';
import type { StoragePort } from '@/application/ports/storage-port';
import type { LoggingDraft } from '@/application/ports/storage-port';
import { touch } from './persistence';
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
  | 'keepFormDraft'
  | 'takeStoredDraft'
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
  const {
    enqueueDraftOp,
    saveDraftOrReport,
    persistDraft,
    commit,
    expectedDraft,
    expectDraft,
    draftStored,
    reportConflict,
    generation,
  } = persistence;
  let keeping = false;
  /** Another window may have created exercises the draft names. */
  const readCatalogue = async (storage: StoragePort): Promise<void> => {
    try {
      set({ catalogue: await storage.listExercises() });
    } catch (error) {
      console.error('Failed to read the exercises again', error);
    }
  };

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
      const { storage } = get();
      const target = get().pendingDraft;
      if (!storage || !target) return;
      await enqueueDraftOp(async () => {
        if (get().pendingDraft !== target) return;
        // Another window may have gone on with it since it was offered.
        let stored: LoggingDraft | undefined;
        try {
          stored = await storage.getDraft();
        } catch (error) {
          console.error('Failed to read the draft', error);
          stored = target;
        }
        draftStored(stored);
        set({
          draft: stored ?? target,
          history: [],
          pendingDraft: undefined,
          pendingDraftChanged: false,
        });
        // Logged or discarded there: said, and nothing is stored until asked.
        if (!stored) await reportConflict(storage);
        else await readCatalogue(storage);
      });
    },

    discardPendingDraft: async () => {
      const { storage } = get();
      const target = get().pendingDraft;
      if (!storage || !target) return;
      await saveDraftOrReport('discard', async () => {
        if (get().pendingDraft !== target) return;
        try {
          await storage.discardDraft(expectedDraft());
        } catch (error) {
          if (!isConflict(error)) throw error;
          // Offer it as it is now, to be discarded or not.
          const stored = await storage.getDraft();
          draftStored(stored);
          set({ pendingDraft: stored, pendingDraftChanged: !!stored });
          return;
        }
        draftStored(null);
        set({ pendingDraft: undefined, pendingDraftChanged: false });
      });
    },

    retrySave: async () => {
      const { storage, draft } = get();
      if (!storage || !draft) return;
      await persistDraft(storage, draft);
    },

    keepFormDraft: async () => {
      const { storage, draft, saveFailure } = get();
      if (!storage || !draft || saveFailure?.action !== 'conflict') return;
      if (keeping) return;
      keeping = true;
      try {
        const { elsewhere, theirs = null, named = [] } = saveFailure;
        let replaced;
        try {
          replaced = await restoreNamedExercises(storage, draft, [
            ...named,
            ...get().catalogue,
          ]);
        } catch (error) {
          // Still in conflict, so it can be asked again.
          console.error('Failed to restore the exercises', error);
          set({
            saveFailure: { ...saveFailure, outOfSpace: isOutOfSpace(error) },
          });
          return;
        }
        const latest = get().draft;
        if (!latest || get().saveFailure !== saveFailure) return;
        const gone = elsewhere === 'logged' || elsewhere === 'discarded';
        const kept = touch(
          repointReplaced(gone ? { ...latest, id: newId() } : latest, replaced),
        );
        expectDraft(theirs);
        set({ draft: kept, saveFailure: undefined, history: [] });
        await readCatalogue(storage);
        await persistDraft(storage, get().draft ?? kept);
      } finally {
        keeping = false;
      }
    },

    takeStoredDraft: async () => {
      const { storage, saveFailure } = get();
      if (!storage || saveFailure?.action !== 'conflict') return;
      await enqueueDraftOp(async () => {
        let stored: LoggingDraft | undefined;
        try {
          stored = await storage.getDraft();
        } catch (error) {
          console.error('Failed to read the draft', error);
          return;
        }
        // Saves of the version being dropped, still waiting, are dropped too.
        generation.resets++;
        draftStored(stored);
        await readCatalogue(storage);
        set({
          draft: stored ?? createDraft(new Date().toISOString()),
          saveFailure: undefined,
          history: [],
          undoStack: [],
          lastConfirmedAt: {},
          lastAddedSetId: undefined,
        });
      });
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
        const { draft: fresh } = await registerWorkoutUseCase(
          storage,
          current,
          expectedDraft(),
        );
        draftStored(null);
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
