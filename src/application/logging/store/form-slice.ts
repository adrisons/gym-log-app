/** Opening the form, reading it again, and replacing what is stored. */

import { FULL_RANGE } from '@/application/date-range';
import { draftHasContent } from '@/application/logging/draft';
import { willFinishLater } from '@/application/errors';
import { repointReplaced } from '@/application/logging/exercise-references';
import type { GetState, LoggingSessionState, SetState } from './state';
import type { Persistence } from './persistence';

/** Runs `apply` after `change`, also if it will finish later: the storage
 * already shows its result. */
async function onceStored(
  change: () => Promise<void>,
  apply: () => void,
): Promise<void> {
  try {
    await change();
  } catch (error) {
    if (willFinishLater(error)) apply();
    throw error;
  }
  apply();
}

export function createFormSlice(
  set: SetState,
  get: GetState,
  persistence: Persistence,
): Pick<
  LoggingSessionState,
  'configure' | 'initialize' | 'reload' | 'replaceStored' | 'replaceExercises'
> {
  const {
    generation,
    replacements,
    readDraft,
    enqueueCatalogueOp,
    enqueueOnBoth,
  } = persistence;

  /** Reads what an import changed, before any later change is shown. */
  const refresh = async (): Promise<void> => {
    const { storage } = get();
    if (!storage) return;
    const { resets } = generation;
    try {
      await enqueueCatalogueOp(async () => {
        const [catalogue, sessions] = await Promise.all([
          storage.listExercises(),
          storage.listSessions(FULL_RANGE),
        ]);
        if (resets === generation.resets) set({ catalogue, sessions });
      });
    } catch (error) {
      console.error('Failed to read the exercises again', error);
    }
  };

  return {
    configure: (storage) => {
      persistence.draftStored(null); // Nothing read from this one yet.
      set({ storage });
    },

    initialize: async () => {
      const { storage } = get();
      if (!storage) return;
      // Reset before the reads below, not after they resolve — a pending
      // debounced commit from a previous visit (ADR-0007's timer is
      // deliberately not cancelled on unmount) can still fire and
      // legitimately set these while this visit's own reads are in
      // flight; resetting afterward would silently erase that signal.
      set({
        justRegisteredWorkout: false,
        lastAddedSetId: undefined,
        exerciseFailure: undefined,
      });
      // Captured synchronously, before awaiting anything below — a
      // concurrent action's own optimistic `set()` call (e.g. `addSet`,
      // or `recoverPendingDraft`/`discardPendingDraft` resolving their own
      // queued turn) always runs synchronously too, so capturing these any
      // later (after the queue wait just below, say) risks absorbing that
      // same mutation into "before" instead of detecting it as a change.
      const draftBeforeReads = get().draft;
      const pendingDraftBeforeReads = get().pendingDraft;
      const catalogueBeforeReads = get().catalogue;
      const started = ++generation.reads;
      const resetsBeforeReads = generation.resets;
      // `readDraft` (not calling `openLoggingForm` directly) queues this
      // read behind whatever draft write is already pending — a debounced
      // commit (ADR-0007's timer outlives unmount) can be mid-write right
      // as this runs, and reading around it can otherwise return the
      // pre-write snapshot even though nothing further mutates `draft` in
      // our own window, which the before/after identity check right after
      // can't catch on its own.
      //
      // `catalogue` below is deliberately *not* queued the same way, so a
      // slow exercise write doesn't hold the form back. If one lands while
      // this reads, the exercises are read again below; if it lands
      // later, `changeCatalogue` applies it to what was read here.
      const [opened, catalogue, sessions] = await Promise.all([
        readDraft(storage),
        storage.listExercises(),
        storage.listSessions(FULL_RANGE),
      ]);
      if (generation.resets !== resetsBeforeReads) return;
      // Same reasoning as `draft` above, for the other slices these reads
      // can also race: `createExercise`/`editExercise` against `catalogue`,
      // `recoverPendingDraft`/`discardPendingDraft` against `pendingDraft`
      // — only overwrite a slice if
      // nothing else already did while we were reading.
      set((state) => ({
        // Another draft has its own changes to undo.
        ...(opened && state.draft === draftBeforeReads
          ? { draft: opened.draft, history: [] }
          : {}),
        ...(opened && state.pendingDraft === pendingDraftBeforeReads
          ? { pendingDraft: opened.pendingDraft }
          : {}),
        ...(started === generation.reads && {
          ...(state.catalogue === catalogueBeforeReads && { catalogue }),
          sessions,
        }),
      }));
      if (get().catalogue !== catalogue && started === generation.reads) {
        // What changed may be all there is in memory: before the first read,
        // `/exercises` works without it.
        await enqueueCatalogueOp(async () => {
          const latest = await storage.listExercises();
          if (
            generation.resets === resetsBeforeReads &&
            started === generation.reads
          ) {
            set({ catalogue: latest });
          }
        });
      }
    },

    reload: async () => {
      const { storage, draft, initialize } = get();
      if (!storage) return;
      if (!draft || !draftHasContent(draft)) return initialize();
      const before = get().catalogue;
      const started = ++generation.reads;
      const [catalogue, sessions] = await Promise.all([
        storage.listExercises(),
        storage.listSessions(FULL_RANGE),
      ]);
      if (started !== generation.reads) return;
      set((state) => {
        // Created or edited while reading: newer than what was read.
        const newer = state.catalogue.filter((e) => !before.includes(e));
        const newerIds = new Set(newer.map((e) => e.id));
        return {
          catalogue: [
            ...catalogue.filter((e) => !newerIds.has(e.id)),
            ...newer,
          ],
          sessions,
        };
      });
    },

    replaceExercises: (replaced, change) =>
      enqueueOnBoth(() =>
        onceStored(change, () => {
          generation.reads++;
          replacements.push(...replaced);
          persistence.draftRewritten(
            (id) => replaced.find(({ from }) => from === id)?.into ?? id,
          );
          set(({ draft, pendingDraft }) => ({
            draft: draft && repointReplaced(draft, replaced),
            pendingDraft:
              pendingDraft && repointReplaced(pendingDraft, replaced),
            // They may bring back an exercise that is now gone.
            undoStack: [],
            history: [],
          }));
          // Queued behind this one, so not awaited here.
          void refresh();
        }),
      ),

    replaceStored: (change) =>
      enqueueOnBoth(() =>
        onceStored(change, () => {
          generation.resets++;
          generation.reads++;
          set({
            draft: undefined,
            pendingDraft: undefined,
            pendingDraftChanged: false,
            undoStack: [],
            history: [],
            catalogue: [],
            sessions: [],
            saveFailure: undefined,
            exerciseFailure: undefined,
          });
        }),
      ),
  };
}
