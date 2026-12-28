/**
 * FR-001/002/006: reverse-chronological session list, grouped by month,
 * one-line summarized, with search-by-exercise-name and an FR-006 empty
 * state. Reads `listExercises()`/`listSessions()` directly via
 * `requireStorage()`.
 *
 * `docs/requirements.md` FR-1/FR-6 (ADR-0043): the primary "Log session"
 * action lives here as a floating action linking to `/log` (there is no
 * persistent nav tab for it — `docs/design.md` §6). Search filters the
 * list by exercise name (`application/diary/diary-search.ts`), replacing
 * an earlier jump-to-a-specific-date control (ADR-0043).
 *
 * Bulk select (ADR-0026) is off until "Select", on the search line, is
 * pressed. While on, each card is one toggle button — no navigation — a
 * Cancel/Delete bar takes "Select"'s place (ADR-0027) and the FAB is hidden.
 * Deleting/undoing is orchestrated by
 * `deleteSessionsWithUndo` (`application/diary/diary-bulk-delete.ts`) —
 * this screen never calls a `StoragePort` write method itself
 * (`storage-access.ts` documents its instance as read-only for the diary/
 * search/progression screens); this component only applies the optimistic
 * UI update and reacts to the returned handle's outcome (rolling back
 * sessions whose delete failed) or to "Undo" (which the handle guarantees
 * waits for the original delete to finish before restoring, so the two
 * can never race for the same id). Multiple delete batches can be pending
 * at once, each with its own 5-second `UndoToast`. `SessionListItem`
 * below is inferred from `requireStorage()`'s own return type rather than
 * imported from `domain/`, so this file never crosses the
 * presentation→domain boundary (`docs/architecture.md`'s forbidden-edge
 * table) while still keeping full `Session` objects for exact restoration.
 */
import {
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@/presentation/design/icons';
import { SearchField } from '@/presentation/design/search-field';
import { ScrollScrubber } from '@/presentation/design/scroll-scrubber';
import {
  SelectionBar,
  SelectToggle,
  useSelection,
} from '@/presentation/design/selection';
import { ScrollToTopButton } from '@/presentation/design/scroll-to-top-button';
import { useSetScreenTitle } from '@/presentation/nav/screen-title';
import { LoadFailed } from '@/presentation/errors/load-failed';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import {
  formatMonthHeading,
  formatWeekday,
} from '@/presentation/design/format-date';
import { requireStorage } from '@/application/storage-access';
import { FULL_RANGE } from '@/application/date-range';
import { buildDiarySessionSummary } from '@/application/diary/diary-summary';
import type { DiarySessionSummary } from '@/application/diary/diary-summary';
import { filterSessionsByExerciseName } from '@/application/diary/diary-search';
import { deleteSessionsWithUndo } from '@/application/diary/diary-bulk-delete';
import type { BulkDeleteHandle } from '@/application/diary/diary-bulk-delete';
import type { Exercise, ExerciseId } from '@/application/logging/use-cases';
import { UndoToast } from '@/presentation/logging/undo-toast';
import { DiarySessionList } from './diary-session-list';
import './diary.css';

type SessionListItem = Awaited<
  ReturnType<ReturnType<typeof requireStorage>['listSessions']>
>[number];

const DELETE_UNDO_MS = 5000;

interface PendingDeleteBatch {
  batchId: string;
  ids: Set<string>;
  snapshot: SessionListItem[];
  expiresAt: number;
  handle: BulkDeleteHandle;
  /** Set by `undoDelete` before it removes this batch, so a still-pending
   * `handle.settled` reaction (rolling back failed deletes) knows undo
   * already restored everything and skips its own, now-redundant patch. */
  undone: { current: boolean };
}

/** Today's date, written as the diary writes its days, over the fact that
 * there is nothing to list yet (ADR-0037). */
function EmptyDiary() {
  const today = new Date();
  const now = today.toISOString();
  const month = `${today.getFullYear()}-${today.getMonth() + 1}`;
  return (
    <div className="diary-screen__empty">
      <h2 className="diary-screen__month detail marked">
        {formatMonthHeading(month)}
      </h2>
      <p className="diary-screen__session-day diary-screen__today">
        {today.getDate()}{' '}
        <span className="diary-screen__session-weekday detail">
          {formatWeekday(now)}
        </span>
      </p>
      <p className="empty-text">
        No sessions logged yet — sessions you log will show up here.
      </p>
    </div>
  );
}

export function DiaryScreen() {
  useSetScreenTitle('Diary');
  const [sessions, setSessions] = useState<SessionListItem[] | undefined>(
    undefined,
  );
  const [summaries, setSummaries] = useState<DiarySessionSummary[] | undefined>(
    undefined,
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [notRestored, setNotRestored] = useState(false);
  const selection = useSelection();
  const [pendingDeletes, setPendingDeletes] = useState<PendingDeleteBatch[]>(
    [],
  );
  const exercisesByIdRef = useRef(new Map<ExerciseId, Exercise>());
  const { failed, retry } = useScreenLoad(
    useCallback(async () => {
      const storage = requireStorage();
      const [exercises, loadedSessions] = await Promise.all([
        storage.listExercises(),
        storage.listSessions(FULL_RANGE),
      ]);
      const exercisesById = new Map<ExerciseId, Exercise>(
        exercises.map((exercise) => [exercise.id, exercise]),
      );
      return () => {
        exercisesByIdRef.current = exercisesById;
        setSessions(loadedSessions);
        setSummaries(
          loadedSessions.map((session) =>
            buildDiarySessionSummary(session, exercisesById),
          ),
        );
      };
    }, []),
  );

  function mergeSessionsSortedDesc(
    current: SessionListItem[] | undefined,
    toAdd: SessionListItem[],
  ): SessionListItem[] {
    const restored = [...(current ?? []), ...toAdd];
    restored.sort((a, b) => b.dateTime.localeCompare(a.dateTime));
    return restored;
  }

  function deleteSelection() {
    if (!sessions || selection.selected.size === 0) return;
    const storage = requireStorage();
    const ids = selection.selected;
    const toDelete = sessions.filter((session) => ids.has(session.id));
    const remaining = sessions.filter((session) => !ids.has(session.id));

    // Optimistic: the list updates before every delete is confirmed
    // (constitution Principle II).
    setSessions(remaining);
    setSummaries(
      remaining.map((session) =>
        buildDiarySessionSummary(session, exercisesByIdRef.current),
      ),
    );
    selection.stop();

    const handle = deleteSessionsWithUndo(storage, toDelete);
    const batchId = handle.batchId;
    const undone = { current: false };
    setPendingDeletes((current) => [
      ...current,
      {
        batchId,
        ids: new Set(ids),
        snapshot: toDelete,
        expiresAt: Date.now() + DELETE_UNDO_MS,
        handle,
        undone,
      },
    ]);
    // `UndoToast` renders nothing once its own countdown reaches zero, but
    // this batch's own bookkeeping (its `Session` snapshot, its handle)
    // stays referenced until something removes it — undoing does, but an
    // expired, never-undone batch otherwise never would, growing this list
    // for as long as the screen stays mounted.
    setTimeout(() => {
      if (undone.current) return;
      setPendingDeletes((current) =>
        current.filter((batch) => batch.batchId !== batchId),
      );
    }, DELETE_UNDO_MS);

    void handle.settled.then(({ failures }) => {
      // Undo already restored everything for this batch — re-adding just
      // the failures now would duplicate them (finding this ran after an
      // undo is a race, not a bug: the user can act before a background
      // delete settles).
      if (undone.current || failures.length === 0) return;
      const failedIds = new Set<string>(failures.map((session) => session.id));
      setSessions((current) => {
        const restored = mergeSessionsSortedDesc(current, failures);
        setSummaries(
          restored.map((session) =>
            buildDiarySessionSummary(session, exercisesByIdRef.current),
          ),
        );
        return restored;
      });
      // Narrow the still-open undo window to the sessions that actually
      // got deleted — the ones that failed are already back above and
      // never left storage, so undoing this batch later must not touch
      // them again.
      setPendingDeletes((current) =>
        current
          .map((batch) =>
            batch.batchId === batchId
              ? {
                  ...batch,
                  ids: new Set(
                    [...batch.ids].filter((id) => !failedIds.has(id)),
                  ),
                  snapshot: batch.snapshot.filter(
                    (session) => !failedIds.has(session.id),
                  ),
                }
              : batch,
          )
          .filter((batch) => batch.ids.size > 0),
      );
    });
  }

  async function undoDelete(batchId: string) {
    const batch = pendingDeletes.find((b) => b.batchId === batchId);
    if (!batch) return;
    batch.undone.current = true;
    setNotRestored(false);
    setPendingDeletes((current) =>
      current.filter((b) => b.batchId !== batchId),
    );
    // `restore` waits for this batch's own deletes to finish first, so it
    // can never race them for the same id even if they're still in flight.
    const { failures, restored } = await batch.handle.restore();
    // Merge back in rather than re-fetching everything: the deletion was
    // optimistic (Principle II), so undo stays symmetric with it — the UI
    // is what's authoritative here, `restore` above is what makes storage
    // agree with it. Only the sessions `restore` actually confirmed are
    // re-added — one failed `saveSession` must never make the visible list
    // claim a session is back when storage disagrees (the rest of the
    // batch still restores normally; there's nothing to undo the undo of).
    setSessions((current) => {
      const merged = mergeSessionsSortedDesc(current, restored);
      setSummaries(
        merged.map((session) =>
          buildDiarySessionSummary(session, exercisesByIdRef.current),
        ),
      );
      return merged;
    });
    if (failures.length > 0) setNotRestored(true);
  }

  // The field shows each character at once; the list follows when it can.
  const listQuery = useDeferredValue(searchQuery);
  const filteredSummaries = useMemo(
    () => filterSessionsByExerciseName(summaries ?? [], listQuery),
    [summaries, listQuery],
  );

  if (failed || summaries === undefined || sessions === undefined) {
    return (
      <main className="screen diary-screen" aria-label="Diary">
        {failed && <LoadFailed onRetry={retry} />}
      </main>
    );
  }

  const undoToasts = pendingDeletes.map((batch) => (
    <UndoToast
      key={batch.batchId}
      message={`${batch.ids.size} session${batch.ids.size === 1 ? '' : 's'} deleted`}
      expiresAt={batch.expiresAt}
      onUndo={() => void undoDelete(batch.batchId)}
    />
  ));

  const restoreNotice = notRestored && (
    <p className="empty-text" role="alert">
      Some workouts weren&rsquo;t brought back. They may have been changed or
      deleted in another window.
    </p>
  );

  if (summaries.length === 0) {
    return (
      <main className="screen diary-screen" aria-label="Diary">
        {restoreNotice}
        <EmptyDiary />
        <Link to="/log" className="fab">
          <Icon name="plus" />
          Log session
        </Link>
        {undoToasts}
      </main>
    );
  }

  return (
    <main
      className="screen diary-screen screen--floating-actions"
      aria-label="Diary"
    >
      <SearchField
        label="Search by exercise"
        placeholder="Search by exercise"
        value={searchQuery}
        onChange={setSearchQuery}
      >
        {!selection.active && <SelectToggle selection={selection} />}
      </SearchField>
      {selection.active && (
        <SelectionBar
          noun="session"
          selection={selection}
          onDelete={deleteSelection}
        />
      )}
      {restoreNotice}
      {filteredSummaries.length === 0 && (
        <p className="empty-text">
          No sessions match &ldquo;{listQuery.trim()}&rdquo;.
        </p>
      )}
      <DiarySessionList
        summaries={filteredSummaries}
        query={listQuery}
        selecting={selection.active}
        selected={selection.selected}
        onToggle={selection.toggle}
      />

      <ScrollScrubber />
      <ScrollToTopButton />

      {!selection.active && (
        <Link to="/log" className="fab">
          <Icon name="plus" />
          Log session
        </Link>
      )}

      {undoToasts}
      {filteredSummaries.length > 0 && (
        <p className="list-end detail">
          You&apos;ve reached the end — let&apos;s fill this up with workouts!
        </p>
      )}
    </main>
  );
}
