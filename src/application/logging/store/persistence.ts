/**
 * How the slices write to storage: in order, counted while running, and with
 * a failure turned into state the screen shows. One per store instance.
 */

import type {
  StoragePort,
  DraftVersion,
  LoggingDraft,
} from '@/application/ports/storage-port';
import { repointReplaced } from '@/application/logging/exercise-references';
import type { ExerciseReplacement } from '@/application/ports/storage-port';
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId, SessionId } from '@/domain/ids';
import { draftVersion } from '@/application/stored-changes';
import { namedExercises } from '@/application/logging/restore-exercises';
import {
  isConflict,
  isOutOfSpace,
  willFinishLater,
} from '@/application/errors';
import { openLoggingForm } from '@/application/logging/use-cases';
import { draftHasContent } from '@/application/logging/draft';
import {
  recordChange,
  sameContent,
} from '@/application/logging/session-history';
import { createWriteQueues } from './write-queues';
import type {
  GetState,
  LoggingSessionState,
  SaveFailure,
  SetState,
} from './state';

export function touch(draft: LoggingDraft): LoggingDraft {
  return { ...draft, lastEditedAt: new Date().toISOString() };
}

export function createPersistence(set: SetState, get: GetState) {
  const queues = createWriteQueues();
  const { enqueueDraftOp, enqueueCatalogueOp } = queues;
  /** How many times the form was forgotten (`resets`), and only the newest
   * read of the catalogue and the history is shown (`reads`). */
  const generation = { resets: 0, reads: 0 };
  /** Every exercise that an import took the place of, oldest first. */
  const replacements: ExerciseReplacement[] = [];
  /** The draft this window last read or stored, `null` once it knows there is
   * none. A write expects to find it (spec 022). */
  let storedDraft: DraftVersion | null = null;
  const expectedDraft = (): DraftVersion | null => storedDraft;
  const draftStored = (draft: LoggingDraft | null | undefined): void => {
    storedDraft = draft ? draftVersion(draft) : null;
  };
  const expectDraft = (version: DraftVersion | null): void => {
    storedDraft = version;
  };
  /** Follows a change this window made to the exercises of the stored draft,
   * `undefined` being one it deleted. */
  const draftRewritten = (
    into: (id: ExerciseId) => ExerciseId | undefined,
  ): void => {
    if (!storedDraft) return;
    storedDraft = {
      ...storedDraft,
      exerciseIds: storedDraft.exerciseIds.flatMap((id) => into(id) ?? []),
    };
  };
  /** Says what the other window did, so the user can choose what to keep. */
  const reportConflict = async (storage: StoragePort): Promise<void> => {
    const mine = get().draft;
    let elsewhere: NonNullable<SaveFailure['elsewhere']> = 'changed';
    let theirs: SaveFailure['theirs'] = storedDraft;
    try {
      const stored = await storage.getDraft();
      theirs = stored ? draftVersion(stored) : null;
      // Logged comes first: that workout must not be written over, whatever
      // the other window started since.
      if (mine && (await storage.getSession(mine.id as SessionId))) {
        elsewhere = 'logged';
      } else if (!stored) {
        elsewhere = 'discarded';
      } else if (stored.id !== mine?.id) {
        elsewhere = 'replaced';
      }
    } catch (error) {
      console.error('Failed to read what the other window saved', error);
    }
    set({
      saveFailure: {
        action: 'conflict',
        outOfSpace: false,
        elsewhere,
        theirs,
        named: mine ? namedExercises(mine, get().catalogue) : [],
      },
    });
  };
  const unlessFinishesLater = async (change: Promise<void>): Promise<void> => {
    try {
      await change;
    } catch (error) {
      if (!willFinishLater(error)) throw error;
      console.error('A change will finish later', error);
    }
  };
  /** Until `save` ends, reloading the app would cut it off. */
  const whileSaving = async <T>(save: Promise<T>): Promise<T> => {
    set((state) => ({ savesRunning: state.savesRunning + 1 }));
    try {
      return await save;
    } finally {
      set((state) => ({ savesRunning: state.savesRunning - 1 }));
    }
  };
  /** Changes stored exercises, and shows the result before the next change
   * starts: two that overlap are shown in the order they are stored. */
  const changeCatalogue = <T>(
    change: () => Promise<T>,
    show: (catalogue: Exercise[], result: T) => Exercise[],
  ): Promise<T> =>
    whileSaving(
      enqueueCatalogueOp(async () => {
        const result = await change();
        set(({ catalogue }) => ({ catalogue: show(catalogue, result) }));
        return result;
      }),
    );
  /** Runs a save nobody waits for, turning a failure into state the screen
   * shows instead of an unhandled rejection (spec 014 FR-006). */
  const saveOrReport = async (
    action: SaveFailure['action'],
    save: () => Promise<unknown>,
  ): Promise<void> => {
    const slot = action === 'exercise' ? 'exerciseFailure' : 'saveFailure';
    try {
      await save();
      set({ [slot]: undefined });
    } catch (error) {
      console.error(`Failed to save (${action})`, error);
      const { storage } = get();
      if (isConflict(error) && storage && action !== 'discard') {
        await reportConflict(storage);
        return;
      }
      set({ [slot]: { action, outOfSpace: isOutOfSpace(error) } });
    }
  };
  /** The result is reported within the turn, so the next operation in the
   * queue already sees it. */
  const saveDraftOrReport = async (
    action: SaveFailure['action'],
    save: () => Promise<unknown>,
  ): Promise<void> => {
    const started = generation.resets;
    await whileSaving(
      enqueueDraftOp(async () => {
        // What it would save was replaced while it waited.
        if (started !== generation.resets) return;
        // Nothing is written over another window's work until the user chooses.
        if (get().saveFailure?.action === 'conflict') return;
        await saveOrReport(action, save);
      }),
    );
  };
  // FR-024 (ADR-0009): persists the active draft once it has content
  // (`draftHasContent`), or removes it from storage once it no longer does
  // (e.g. the user deletes its last block) — the single rule that makes
  // both "no data ⇒ nothing stored" and "some data ⇒ recoverable draft"
  // fall out of *when* this is called, rather than a separate check at
  // every call site. Editing only the session's date-time on an
  // otherwise-empty draft therefore persists nothing (FR-024's explicit
  // carve-out). Queued (`enqueueDraftOp`) the same as every other draft
  // write, so it's always ordered against `registerWorkout`/
  // `recoverPendingDraft`/`discardPendingDraft` below.
  const persistDraft = async (
    storage: StoragePort,
    draft: LoggingDraft,
  ): Promise<void> => {
    // An unresolved pending draft is the stored one: writing here would
    // replace it before the user chose (FR-028).
    if (get().pendingDraft) return;
    const known = replacements.length;
    await saveDraftOrReport('change', async () => {
      if (draftHasContent(draft)) {
        // An import may have replaced exercises while this waited.
        await storage.saveDraft(
          repointReplaced(draft, replacements.slice(known)),
          storedDraft,
        );
        draftStored(draft);
      } else if (storedDraft) {
        // Only one this window stored is its own to remove.
        await storage.discardDraft(storedDraft);
        draftStored(null);
      }
    });
  };
  /** `undefined` if the form holds changes that never reached storage: they
   * exist only there, so they stay, with their message, instead of making way
   * for the stored draft (spec 014 FR-006). Even an empty form counts: its
   * last block may have been deleted. */
  const readDraft = (
    storage: StoragePort,
  ): Promise<
    { draft: LoggingDraft; pendingDraft: LoggingDraft | undefined } | undefined
  > =>
    enqueueDraftOp(() => {
      const { draft, saveFailure } = get();
      if (draft && saveFailure && saveFailure.action !== 'discard') {
        return Promise.resolve(undefined);
      }
      set({ saveFailure: undefined, pendingDraftChanged: false });
      return openLoggingForm(storage).then((opened) => {
        draftStored(opened.pendingDraft);
        return opened;
      });
    });

  /** Applies a changed draft optimistically, records it in the history
   * (ADR-0026) and persists it. A change that changes nothing is dropped. */
  const commit = async (
    storage: StoragePort,
    current: LoggingDraft,
    changed: LoggingDraft,
    step: { label: string; coalesceKey?: string },
    extra: Partial<LoggingSessionState> = {},
  ): Promise<void> => {
    if (sameContent(current, changed)) return;
    const updated = touch(changed);
    set((state) => ({
      ...extra,
      draft: updated,
      history: recordChange(state.history, current, changed, step),
    }));
    await persistDraft(storage, updated);
  };

  return {
    ...queues,
    generation,
    replacements,
    unlessFinishesLater,
    whileSaving,
    changeCatalogue,
    saveOrReport,
    saveDraftOrReport,
    persistDraft,
    readDraft,
    expectedDraft,
    expectDraft,
    draftStored,
    draftRewritten,
    reportConflict,
    commit,
  };
}

export type Persistence = ReturnType<typeof createPersistence>;
