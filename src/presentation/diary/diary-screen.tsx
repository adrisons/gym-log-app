/**
 * FR-001/002/006: reverse-chronological session list, grouped by month,
 * one-line summarized, with search-by-exercise-name and an FR-006 empty
 * state. Reads `listExercises()`/`listSessions()` directly via
 * `requireStorage()`.
 *
 * `docs/requirements.md` FR-1/FR-6 (ADR-0009): the primary "Log session"
 * action lives here as a floating action linking to `/log` (there is no
 * persistent nav tab for it — `docs/design.md` §6). Search filters the
 * list by exercise name (`application/diary/diary-search.ts`), replacing
 * an earlier jump-to-a-specific-date control (ADR-0009).
 *
 * Bulk select (ADR-0025) is off until "Select", under the search field, is
 * pressed. While on, each card is one toggle button — no navigation — and a
 * floating Cancel/Delete bar replaces the FAB.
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
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@/presentation/design/icons';
import { ScrollScrubber } from '@/presentation/design/scroll-scrubber';
import {
  SelectionBar,
  SelectToggle,
  useSelection,
} from '@/presentation/design/selection';
import { ScrollToTopButton } from '@/presentation/design/scroll-to-top-button';
import { useSetScreenTitle } from '@/presentation/nav/screen-title';
import {
  formatDiaryDate,
  formatMonthHeading,
} from '@/presentation/design/format-date';
import { requireStorage } from '@/application/storage-access';
import { useLoggingSession } from '@/application/logging/logging-store';
import { allStoredDataRange } from '@/application/date-range';
import { buildDiarySessionSummary } from '@/application/diary/diary-summary';
import type { DiarySessionSummary } from '@/application/diary/diary-summary';
import { groupSessionsByMonth } from '@/application/diary/diary-grouping';
import { filterSessionsByExerciseName } from '@/application/diary/diary-search';
import { deleteSessionsWithUndo } from '@/application/diary/diary-bulk-delete';
import type { BulkDeleteHandle } from '@/application/diary/diary-bulk-delete';
import type { Exercise, ExerciseId } from '@/application/logging/use-cases';
import { UndoToast } from '@/presentation/logging/undo-toast';
import { SessionSavedToast } from './session-saved-toast';
import './diary.css';

/** The stored movement patterns (FR-5) in words a reader recognises. */
function describeMovement(kindOfWork: string): string {
  // Only the whole pattern `hinge`: patterns are free text, so another one
  // may already contain the word ("hip hinge").
  const patterns = kindOfWork
    .split(', ')
    .map((pattern) => (pattern === 'hinge' ? 'hip hinge' : pattern));
  return `Movement: ${patterns.join(', ')}`;
}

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

export function DiaryScreen() {
  useSetScreenTitle('Diary');
  // Read reactively, not just once at mount: `LoggingScreen`'s "Log
  // workout" control (ADR-0009) awaits `registerWorkout()` before
  // navigating here, so in practice the flag is already true by the time
  // this screen mounts — but reading it live rather than snapshotting once
  // costs nothing and stays correct if that ordering ever changes.
  // `SessionSavedToast`'s own `onDismiss` clears it once shown, so a later
  // remount of this same route (browser back/forward, or any other way of
  // arriving here) with nothing new registered since renders nothing.
  const justRegisteredWorkout = useLoggingSession(
    (s) => s.justRegisteredWorkout,
  );
  const [sessions, setSessions] = useState<SessionListItem[] | undefined>(
    undefined,
  );
  const [summaries, setSummaries] = useState<DiarySessionSummary[] | undefined>(
    undefined,
  );
  const [searchQuery, setSearchQuery] = useState('');
  const selection = useSelection();
  const [pendingDeletes, setPendingDeletes] = useState<PendingDeleteBatch[]>(
    [],
  );
  const exercisesByIdRef = useRef(new Map<ExerciseId, Exercise>());
  // Tracked so the unmount cleanup below can tell whether this visit's
  // async load ever actually finished — while it's still `true`, this
  // screen is stuck on its own loading `<main>` (below) and never renders
  // `SessionSavedToast` at all, however long the load takes.
  const stillLoadingRef = useRef(true);
  useEffect(() => {
    stillLoadingRef.current = summaries === undefined || sessions === undefined;
  });

  // Leaving while still loading, with a workout already registered this
  // visit, means `SessionSavedToast` never mounted at all — its own
  // unmount cleanup can't consume `justRegisteredWorkout` if it was never
  // rendered to begin with, leaving the flag to surface as a stale
  // "Session saved" on a later, unrelated visit to this same route
  // (Copilot review, PR #22).
  useEffect(() => {
    return () => {
      if (
        stillLoadingRef.current &&
        useLoggingSession.getState().justRegisteredWorkout
      ) {
        useLoggingSession.getState().clearJustRegisteredWorkout();
      }
    };
  }, []);

  useEffect(() => {
    void (async () => {
      const storage = requireStorage();
      const [exercises, loadedSessions] = await Promise.all([
        storage.listExercises(),
        storage.listSessions(allStoredDataRange()),
      ]);
      const exercisesById = new Map<ExerciseId, Exercise>(
        exercises.map((exercise) => [exercise.id, exercise]),
      );
      exercisesByIdRef.current = exercisesById;
      setSessions(loadedSessions);
      setSummaries(
        loadedSessions.map((session) =>
          buildDiarySessionSummary(session, exercisesById),
        ),
      );
    })();
  }, []);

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
    setPendingDeletes((current) =>
      current.filter((b) => b.batchId !== batchId),
    );
    // `restore` waits for this batch's own deletes to finish first, so it
    // can never race them for the same id even if they're still in flight.
    const { failures } = await batch.handle.restore();
    // Merge back in rather than re-fetching everything: the deletion was
    // optimistic (Principle II), so undo stays symmetric with it — the UI
    // is what's authoritative here, `restore` above is what makes storage
    // agree with it. Only the sessions `restore` actually confirmed are
    // re-added — one failed `saveSession` must never make the visible list
    // claim a session is back when storage disagrees (the rest of the
    // batch still restores normally; there's nothing to undo the undo of).
    const failedIds = new Set(failures.map((session) => session.id));
    const restoredSessions = batch.snapshot.filter(
      (session) => !failedIds.has(session.id),
    );
    setSessions((current) => {
      const restored = mergeSessionsSortedDesc(current, restoredSessions);
      setSummaries(
        restored.map((session) =>
          buildDiarySessionSummary(session, exercisesByIdRef.current),
        ),
      );
      return restored;
    });
  }

  if (summaries === undefined || sessions === undefined) {
    return <main className="screen diary-screen" aria-label="Diary" />;
  }

  const undoToasts = pendingDeletes.map((batch) => (
    <UndoToast
      key={batch.batchId}
      message={`${batch.ids.size} session${batch.ids.size === 1 ? '' : 's'} deleted`}
      expiresAt={batch.expiresAt}
      onUndo={() => void undoDelete(batch.batchId)}
    />
  ));

  if (summaries.length === 0) {
    return (
      <main className="screen diary-screen" aria-label="Diary">
        <p className="empty-text">
          No sessions logged yet — sessions you log will show up here.
        </p>
        <Link to="/log" className="fab">
          <Icon name="plus" />
          Log session
        </Link>
        {undoToasts}
        {justRegisteredWorkout && (
          <SessionSavedToast
            onDismiss={() =>
              useLoggingSession.getState().clearJustRegisteredWorkout()
            }
          />
        )}
      </main>
    );
  }

  const filteredSummaries = filterSessionsByExerciseName(
    summaries,
    searchQuery,
  );
  const groups = groupSessionsByMonth(filteredSummaries);

  return (
    <main
      className="screen diary-screen screen--floating-actions"
      aria-label="Diary"
    >
      <label className="diary-screen__search">
        <span className="diary-screen__search-label">
          <Icon name="search" />
          Search by exercise
        </span>
        <input
          type="text"
          className="field-input"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="e.g. bench press"
        />
      </label>
      <SelectToggle selection={selection} />
      {filteredSummaries.length === 0 && (
        <p className="empty-text">
          No sessions match &ldquo;{searchQuery.trim()}&rdquo;.
        </p>
      )}
      {groups.map((group) => (
        <section
          key={group.monthKey}
          aria-label={formatMonthHeading(group.monthKey)}
        >
          <h2 className="diary-screen__month">
            {formatMonthHeading(group.monthKey)}
          </h2>
          <ul className="list diary-screen__session-list">
            {group.sessions.map((session) => {
              const content = (
                <>
                  <span
                    className="diary-screen__session-day"
                    aria-hidden="true"
                  >
                    {new Date(session.dateTime).getDate()}
                  </span>
                  <span className="diary-screen__session-link-body">
                    {session.name && (
                      <span className="diary-screen__session-link-name">
                        {session.name}
                      </span>
                    )}
                    {/* The day is in the square and the month in the
                        heading; the card still names its date for
                        assistive tech. */}
                    <span className="diary-screen__sr-only">
                      {formatDiaryDate(session.dateTime)}
                    </span>
                    <span className="diary-screen__session-link-detail diary-screen__session-link-exercises">
                      {session.mainExerciseNames.join(', ') || 'No exercises'}
                    </span>
                    {session.kindOfWork && (
                      <span className="diary-screen__session-link-detail">
                        {describeMovement(session.kindOfWork)}
                      </span>
                    )}
                  </span>
                </>
              );
              return (
                <li
                  key={session.sessionId}
                  data-scrub-label={formatMonthHeading(group.monthKey)}
                >
                  {selection.active ? (
                    <button
                      type="button"
                      className="diary-screen__session-row selectable-card"
                      aria-pressed={selection.selected.has(session.sessionId)}
                      onClick={() => selection.toggle(session.sessionId)}
                    >
                      {content}
                    </button>
                  ) : (
                    <Link
                      to={`/diary/${session.sessionId}`}
                      className="diary-screen__session-row diary-screen__session-link"
                    >
                      {content}
                      <Icon name="chevron-right" />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <ScrollScrubber />
      <ScrollToTopButton />

      {!selection.active && (
        <Link to="/log" className="fab">
          <Icon name="plus" />
          Log session
        </Link>
      )}

      {selection.active && (
        <SelectionBar
          noun="session"
          selection={selection}
          onDelete={deleteSelection}
        />
      )}

      {undoToasts}
      {filteredSummaries.length > 0 && (
        <p className="list-end">
          You&apos;ve reached the end — let&apos;s fill this up with workouts!
        </p>
      )}
      {justRegisteredWorkout && (
        <SessionSavedToast
          onDismiss={() =>
            useLoggingSession.getState().clearJustRegisteredWorkout()
          }
        />
      )}
    </main>
  );
}
