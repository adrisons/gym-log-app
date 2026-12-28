/** The exercise catalogue and the categories. */

import {
  searchExercises as searchExercisesUseCase,
  createExercise as createExerciseUseCase,
  editExercise as editExerciseUseCase,
  editExercises as editExercisesUseCase,
  suggestFreeTextLoads as suggestFreeTextLoadsUseCase,
  mergeExercises as mergeExercisesUseCase,
  deleteExerciseCascade as deleteExerciseCascadeUseCase,
  restoreExercise as restoreExerciseUseCase,
  withChanged,
} from '@/application/logging/use-cases';
import {
  deleteCategories as deleteCategoriesUseCase,
  editCategory as editCategoryUseCase,
} from '@/application/catalogue/categories';
import {
  pruneExercise,
  repointExercise,
} from '@/application/logging/exercise-references';
import type { GetState, LoggingSessionState, SetState } from './state';
import type { Persistence } from './persistence';

export function createCatalogueSlice(
  set: SetState,
  get: GetState,
  persistence: Persistence,
): Pick<
  LoggingSessionState,
  | 'searchExercises'
  | 'createExercise'
  | 'editExercise'
  | 'editExercises'
  | 'editCategory'
  | 'deleteCategories'
  | 'suggestFreeTextLoads'
  | 'restoreExercise'
  | 'mergeExercises'
  | 'deleteExerciseCascade'
> {
  const {
    enqueueDraftOp,
    enqueueCatalogueOp,
    enqueueOnBoth,
    whileSaving,
    unlessFinishesLater,
    changeCatalogue,
    draftRewritten,
  } = persistence;

  return {
    searchExercises: (query) => {
      const { catalogue, sessions, draft } = get();
      const usedInDraft =
        draft?.blocks.flatMap((block) =>
          block.exercises.map((entry) => entry.exerciseId),
        ) ?? [];
      return searchExercisesUseCase(query, catalogue, sessions, usedInDraft);
    },

    createExercise: async (input) => {
      const { storage } = get();
      if (!storage) throw new Error('useLoggingSession: not configured yet.');
      // A failure is the caller's to show, next to the name it was given.
      const [created] = await changeCatalogue(
        () => createExerciseUseCase(storage, input),
        withChanged,
      );
      return created;
    },

    editExercise: async (exerciseId, changes) => {
      const { storage } = get();
      if (!storage) throw new Error('useLoggingSession: not configured yet.');
      return changeCatalogue(
        () => editExerciseUseCase(storage, exerciseId, changes),
        (catalogue, result) =>
          result.status === 'collision'
            ? catalogue
            : withChanged(catalogue, result.changed),
      );
    },

    editExercises: async (ids, changes) => {
      const { storage } = get();
      if (!storage) throw new Error('useLoggingSession: not configured yet.');
      await changeCatalogue(
        () => editExercisesUseCase(storage, ids, changes),
        withChanged,
      );
    },

    editCategory: async (name, changes) => {
      const { storage } = get();
      if (!storage) return;
      await changeCatalogue(
        () => editCategoryUseCase(storage, name, changes),
        withChanged,
      );
    },

    deleteCategories: async (names) => {
      const { storage } = get();
      if (!storage) throw new Error('useLoggingSession: not configured yet.');
      await changeCatalogue(
        () => deleteCategoriesUseCase(storage, names),
        withChanged,
      );
    },

    suggestFreeTextLoads: (exerciseId) => {
      const { sessions } = get();
      return suggestFreeTextLoadsUseCase(exerciseId, sessions);
    },
    restoreExercise: async (edit) => {
      const { storage } = get();
      if (!storage) throw new Error('useLoggingSession: not configured yet.');
      return changeCatalogue(
        () => restoreExerciseUseCase(storage, edit),
        withChanged,
      );
    },

    // Merge/cascade-delete repoint or prune the *stored* draft too
    // (contracts/storage-port-extension.md §1) — but the active `draft`
    // being edited (ADR-0009) is not necessarily the stored one at all
    // (it may still be unpersisted), so it is repointed/pruned directly,
    // in memory, with the same pure transforms `infrastructure/exercise-
    // cascade.ts` applies to the stored copy (`application/` cannot import
    // `infrastructure/` — docs/architecture.md's layer table — hence the
    // small duplication in `application/logging/draft.ts`). `pendingDraft`
    // *is* the stored draft, so it's simply re-fetched (queued — see
    // below), which also refreshes an already-rendered recovery banner if
    // the merge/delete just rewrote it (FR-024).
    //
    // The rewrite itself joins *both* queues (`enqueueOnBoth`) since it
    // touches both slices; the catalogue re-fetch and the `pendingDraft`
    // re-fetch then each queue on their own matching queue. Run unqueued,
    // an unrelated in-flight write (e.g. a debounced commit, or
    // `registerWorkout`) could land between the rewrite and the re-fetch,
    // or after either, and silently overwrite the rewrite's own result.
    //
    //
    // `draft` itself is (re-)read *after* awaiting the gated rewrite
    // above, not captured at the top of this action — a concurrent
    // optimistic update (e.g. `addExerciseEntry`) can land in memory
    // while the rewrite is still in flight, and repointing/pruning a
    // stale pre-rewrite snapshot capture would silently discard it once
    // this action's own `set()` below overwrites `draft` with that stale
    // result. The identity check on `set()`
    // closes the remaining, narrower gap the same way `initialize()`'s
    // own does: something mutating `draft` again in the brief window
    // between that re-read and this `set()` call.
    mergeExercises: async (survivorId, loserId) => {
      const { storage, pendingDraft: pendingBefore } = get();
      if (!storage) return;
      await whileSaving(
        enqueueOnBoth(() =>
          unlessFinishesLater(
            mergeExercisesUseCase(storage, survivorId, loserId),
          ),
        ),
      );
      draftRewritten((id) => (id === loserId ? survivorId : id));
      set((state) => ({
        draft: state.draft && repointExercise(state.draft, loserId, survivorId),
        // Older snapshots may point at the exercise that is now gone.
        history: [],
      }));
      // Only refresh the banner if one was already showing — this must
      // never fabricate a pending draft where none existed, since
      // `storage.getDraft()` may just be re-describing the active `draft`
      // itself once it has been persisted.
      const [pendingDraft, catalogue] = await Promise.all([
        pendingBefore ? enqueueDraftOp(() => storage.getDraft()) : undefined,
        enqueueCatalogueOp(() => storage.listExercises()),
      ]);
      set({ pendingDraft, catalogue });
    },

    deleteExerciseCascade: async (exerciseId, hasHistory, confirmed) => {
      const { storage, pendingDraft: pendingBefore } = get();
      if (!storage) return;
      await whileSaving(
        enqueueOnBoth(() =>
          unlessFinishesLater(
            deleteExerciseCascadeUseCase(
              storage,
              exerciseId,
              hasHistory,
              confirmed,
            ),
          ),
        ),
      );
      draftRewritten((id) => (id === exerciseId ? undefined : id));
      set((state) => ({
        draft: state.draft && pruneExercise(state.draft, exerciseId),
        // Older snapshots may point at the exercise that is now gone.
        history: [],
      }));
      const [pendingDraft, catalogue] = await Promise.all([
        pendingBefore ? enqueueDraftOp(() => storage.getDraft()) : undefined,
        enqueueCatalogueOp(() => storage.listExercises()),
      ]);
      set({ pendingDraft, catalogue });
    },
  };
}
