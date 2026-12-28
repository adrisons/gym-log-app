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
 * Deleting and undoing go through `useDeletedWorkouts` (ADR-0049), shared with
 * the session screen: this screen leaves out what the store hides, offers to
 * undo each pending deletion, and reads again after an undo. It never calls a
 * `StoragePort` write method itself (`storage-access.ts` documents its
 * instance as read-only for the diary/search/progression screens).
 * `SessionListItem` below is inferred from `requireStorage()`'s own return
 * type rather than imported from `domain/`, so this file never crosses the
 * presentation→domain boundary (`docs/architecture.md`'s forbidden-edge
 * table).
 */
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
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
import { filterSessionsByExerciseName } from '@/application/diary/diary-search';
import { useDeletedWorkouts } from '@/application/diary/deleted-workouts-store';
import type { Exercise, ExerciseId } from '@/application/logging/use-cases';
import { DeletedWorkoutToasts } from './deleted-workout-toasts';
import { DiarySessionList } from './diary-session-list';
import './diary.css';

type SessionListItem = Awaited<
  ReturnType<ReturnType<typeof requireStorage>['listSessions']>
>[number];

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
  const [loaded, setLoaded] = useState<{
    sessions: SessionListItem[];
    exercisesById: Map<ExerciseId, Exercise>;
  }>();
  const [searchQuery, setSearchQuery] = useState('');
  const selection = useSelection();
  const hidden = useDeletedWorkouts((s) => s.hidden);
  const { failed, retry } = useScreenLoad(
    useCallback(async () => {
      const storage = requireStorage();
      // A read that starts now no longer holds these.
      const deleted = useDeletedWorkouts.getState().deletedIds();
      const [exercises, sessions] = await Promise.all([
        storage.listExercises(),
        storage.listSessions(FULL_RANGE),
      ]);
      const exercisesById = new Map<ExerciseId, Exercise>(
        exercises.map((exercise) => [exercise.id, exercise]),
      );
      return () => {
        setLoaded({ sessions, exercisesById });
        useDeletedWorkouts.getState().forget(deleted);
      };
    }, []),
  );
  // An undo may bring back workouts this list was read without.
  useEffect(
    () =>
      useDeletedWorkouts.subscribe((state, previous) => {
        if (state.restores !== previous.restores) retry();
      }),
    [retry],
  );

  const summaries = useMemo(
    () =>
      loaded?.sessions
        .filter((session) => !hidden.has(session.id))
        .sort((a, b) => b.dateTime.localeCompare(a.dateTime))
        .map((session) =>
          buildDiarySessionSummary(session, loaded.exercisesById),
        ),
    [loaded, hidden],
  );

  function deleteSelection() {
    if (!loaded || selection.selected.size === 0) return;
    const ids = selection.selected;
    selection.stop();
    // The list updates before the deletes are confirmed (constitution
    // Principle II); one that fails comes back.
    void useDeletedWorkouts.getState().remove(
      requireStorage(),
      loaded.sessions.filter((session) => ids.has(session.id)),
    );
  }

  // The field shows each character at once; the list follows when it can.
  const listQuery = useDeferredValue(searchQuery);
  const filteredSummaries = useMemo(
    () => filterSessionsByExerciseName(summaries ?? [], listQuery),
    [summaries, listQuery],
  );

  if (failed || summaries === undefined) {
    return (
      <main className="screen diary-screen" aria-label="Diary">
        {failed && <LoadFailed onRetry={retry} />}
      </main>
    );
  }

  if (summaries.length === 0) {
    return (
      <main className="screen diary-screen" aria-label="Diary">
        <EmptyDiary />
        <Link to="/log" className="fab">
          <Icon name="plus" />
          Log session
        </Link>
        <DeletedWorkoutToasts />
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

      <DeletedWorkoutToasts />
      {filteredSummaries.length > 0 && (
        <p className="list-end detail">
          You&apos;ve reached the end — let&apos;s fill this up with workouts!
        </p>
      )}
    </main>
  );
}
