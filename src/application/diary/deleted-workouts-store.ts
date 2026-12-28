/**
 * The deleted workouts that can still be brought back (spec 022 FR-001/003/
 * 004), wherever they were deleted from. Held here, not by a screen, so the
 * offer to undo outlives leaving it.
 *
 * A workout is `hidden` from a list already on screen from the moment its
 * deletion starts. A list read after the deletion has finished no longer holds
 * it, and `forget` then drops the mark: an import may bring the workout back.
 */
import { create } from 'zustand';
import { isConflict } from '@/application/errors';
import { deleteSessionsWithUndo } from './diary-bulk-delete';
import type { BulkDeleteHandle, BulkDeleteOutcome } from './diary-bulk-delete';
import type { StoragePort } from '@/application/ports/storage-port';
import type { Session } from '@/domain/session';
import type { SessionId } from '@/domain/ids';

export const DELETE_UNDO_MS = 5000;

export interface UndoableDelete {
  batchId: string;
  /** How many workouts Undo brings back. */
  count: number;
  expiresAt: number;
  handle: BulkDeleteHandle;
}

interface DeletedWorkoutsState {
  batches: UndoableDelete[];
  hidden: ReadonlyMap<SessionId, 'deleting' | 'deleted'>;
  /** Deleted, and the undo couldn't write them back. */
  notRestored: Session[];
  /** How many an undo left alone because another window had changed or
   * deleted them (spec 023), until the user has read it. */
  superseded: number;
  dismissSuperseded: () => void;
  /** Grows each time an undo writes workouts back, so lists read again. */
  restores: number;
  /** Starts deleting at once; resolves with the workouts it couldn't delete. */
  remove: (
    storage: StoragePort,
    sessions: Session[],
  ) => Promise<BulkDeleteOutcome>;
  undo: (batchId: string) => Promise<void>;
  /** Writes `notRestored` again. */
  retryRestore: (storage: StoragePort) => Promise<void>;
  /** Drops every offer to undo: the stored data has been rewritten since
   * (import, delete all or old data, merged or deleted exercise), and writing
   * a workout back could undo that or name an exercise that is gone. */
  discard: () => void;
  /** The finished deletions, to `forget` once storage has been read again. */
  deletedIds: () => SessionId[];
  forget: (ids: SessionId[]) => void;
}

export const useDeletedWorkouts = create<DeletedWorkoutsState>()((set, get) => {
  let retrying = false;
  const undone = new Set<string>();

  const mark = (
    ids: SessionId[],
    as: 'deleting' | 'deleted' | undefined,
  ): void => {
    set((state) => {
      const hidden = new Map(state.hidden);
      for (const id of ids) {
        if (as) hidden.set(id, as);
        else hidden.delete(id);
      }
      return { hidden };
    });
  };

  const close = (batchId: string): void => {
    set((state) => ({
      batches: state.batches.filter((batch) => batch.batchId !== batchId),
    }));
  };

  return {
    batches: [],
    hidden: new Map(),
    notRestored: [],
    superseded: 0,
    dismissSuperseded: () => set({ superseded: 0 }),
    restores: 0,

    remove: async (storage, sessions) => {
      const ids = sessions.map((session) => session.id);
      mark(ids, 'deleting');
      const handle = deleteSessionsWithUndo(storage, sessions);
      const { batchId } = handle;
      set((state) => ({
        batches: [
          ...state.batches,
          {
            batchId,
            count: sessions.length,
            expiresAt: Date.now() + DELETE_UNDO_MS,
            handle,
          },
        ],
      }));

      const outcome = await handle.settled;
      // An undo has taken over: it says what happens to these workouts.
      if (undone.has(batchId)) return outcome;
      const kept = new Set(outcome.failures.map((session) => session.id));
      mark([...kept], undefined);
      mark(
        ids.filter((id) => !kept.has(id)),
        'deleted',
      );
      const count = sessions.length - kept.size;
      if (count === 0) {
        close(batchId);
        return outcome;
      }
      // The time to undo counts from here: the session screen only leaves,
      // and shows the offer, once the workout is deleted.
      set((state) => ({
        batches: state.batches.map((batch) =>
          batch.batchId === batchId
            ? { ...batch, count, expiresAt: Date.now() + DELETE_UNDO_MS }
            : batch,
        ),
      }));
      setTimeout(() => close(batchId), DELETE_UNDO_MS);
      return outcome;
    },

    undo: async (batchId) => {
      const batch = get().batches.find((b) => b.batchId === batchId);
      if (!batch) return;
      undone.add(batchId);
      close(batchId);
      // `restore` waits for the deletion to finish, so the two never race.
      const restoring = batch.handle.restore();
      const { failures: kept } = await batch.handle.settled;
      const { failures, superseded } = await restoring;
      // One that was never deleted isn't missing, whatever its write did.
      const stored = new Set(kept.map((session) => session.id));
      const missing = failures.filter((session) => !stored.has(session.id));
      const missingIds = new Set(missing.map((session) => session.id));
      mark([...missingIds], 'deleted');
      mark(
        batch.handle.ids.filter((id) => !missingIds.has(id)),
        undefined,
      );
      set((state) => ({
        notRestored: [...state.notRestored, ...missing],
        superseded: state.superseded + superseded.length,
        restores: state.restores + 1,
      }));
    },

    retryRestore: async (storage) => {
      const sessions = get().notRestored;
      if (retrying || sessions.length === 0) return;
      retrying = true;
      const results = await Promise.allSettled(
        sessions.map((session) => storage.saveSession(session, null)),
      );
      retrying = false;
      const settled = new Set<Session>();
      let superseded = 0;
      results.forEach((result, i) => {
        if (result.status === 'rejected') {
          if (!isConflict(result.reason)) return;
          superseded++;
        }
        settled.add(sessions[i]!);
      });
      if (settled.size === 0) return;
      mark(
        [...settled].map((session) => session.id),
        undefined,
      );
      set((state) => ({
        notRestored: state.notRestored.filter((s) => !settled.has(s)),
        superseded: state.superseded + superseded,
        restores: state.restores + 1,
      }));
    },

    discard: () => set({ batches: [], notRestored: [], superseded: 0 }),

    deletedIds: () =>
      [...get().hidden].filter(([, as]) => as === 'deleted').map(([id]) => id),
    forget: (ids) =>
      mark(
        ids.filter((id) => get().hidden.get(id) === 'deleted'),
        undefined,
      ),
  };
});
