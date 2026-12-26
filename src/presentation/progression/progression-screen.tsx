/**
 * FR-013/014/019: hosts the progression list + chart for one exercise,
 * reading `listSessions(allStoredDataRange())` filtered to sessions
 * referencing it, and driving `buildProgressionSeries` with the
 * currently-selected metric/range.
 */
import { useCallback, useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { requireStorage } from '@/application/storage-access';
import { allStoredDataRange } from '@/application/date-range';
import { buildProgressionSeries } from '@/application/progression/progression-series';
import type {
  ProgressionMetric,
  ProgressionRange,
} from '@/application/progression/progression-series';
import { mostRecentNumericLoad } from '@/application/progression/most-recent-load';
import type {
  Exercise,
  ExerciseId,
  Session,
} from '@/application/logging/use-cases';
import { useSetScreenTitle } from '@/presentation/nav/screen-title';
import { LoadFailed } from '@/presentation/errors/load-failed';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import { ProgressionList } from './progression-list';
import { ProgressionChart } from './progression-chart';
import './progression.css';

export function ProgressionScreen() {
  const { exerciseId } = useParams<{ exerciseId: string }>();
  const [exercise, setExercise] = useState<Exercise | undefined>(undefined);
  // Where it was opened from, and on which metric (spec 015 FR-007).
  const opened = (useLocation().state ?? {}) as {
    from?: string;
    metric?: ProgressionMetric;
  };
  // The title is the screen's own large heading (ADR-0034).
  useSetScreenTitle('', opened.from ?? '/insights');
  const [exerciseSessions, setExerciseSessions] = useState<
    Session[] | undefined
  >(undefined);
  const [metric, setMetric] = useState<ProgressionMetric>(
    opened.metric ?? 'e1rm',
  );
  const [range, setRange] = useState<ProgressionRange>('all');

  const { failed, retry } = useScreenLoad(
    useCallback(async () => {
      if (!exerciseId) return;
      const storage = requireStorage();
      const [foundExercise, sessions] = await Promise.all([
        storage.getExercise(exerciseId as ExerciseId),
        storage.listSessions(allStoredDataRange()),
      ]);
      return () => {
        setExercise(foundExercise);
        setExerciseSessions(
          sessions.filter((session) =>
            session.blocks.some((block) =>
              block.exercises.some(
                (entry) => entry.exerciseId === (exerciseId as ExerciseId),
              ),
            ),
          ),
        );
      };
    }, [exerciseId]),
  );

  const fixedLoadValue = useMemo(
    () =>
      exerciseSessions
        ? mostRecentNumericLoad(exerciseSessions, exerciseId as ExerciseId)
        : undefined,
    [exerciseSessions, exerciseId],
  );

  const series = useMemo(() => {
    if (!exerciseSessions || !exerciseId) return undefined;
    return buildProgressionSeries(
      exerciseSessions,
      exerciseId as ExerciseId,
      metric,
      range,
      fixedLoadValue,
    );
  }, [exerciseSessions, exerciseId, metric, range, fixedLoadValue]);

  if (!exerciseId) {
    return null;
  }

  if (failed || !series || !exerciseSessions) {
    return (
      <main className="screen progression-screen" aria-label="Progression">
        {failed && <LoadFailed onRetry={retry} />}
      </main>
    );
  }

  // FR-021: the initially-selected metric ('e1rm') can turn out to be
  // unavailable for this exercise; fall back to the first metric that is.
  const effectiveMetric = series.availableMetrics.includes(metric)
    ? metric
    : series.availableMetrics[0]!;
  const effectiveSeries =
    effectiveMetric === metric
      ? series
      : buildProgressionSeries(
          exerciseSessions,
          exerciseId as ExerciseId,
          effectiveMetric,
          range,
          fixedLoadValue,
        );

  return (
    <main className="screen progression-screen" aria-label="Progression">
      <div className="session-heading">
        <h1 className="session-heading__title">{exercise?.canonicalName}</h1>
      </div>
      {exerciseSessions.length === 0 ? (
        <p className="empty-text">No sessions logged for this exercise yet.</p>
      ) : (
        <>
          <ProgressionChart
            series={effectiveSeries}
            metric={effectiveMetric}
            range={range}
            onMetricChange={setMetric}
            onRangeChange={setRange}
          />
          <ProgressionList rows={effectiveSeries.listRows} />
        </>
      )}
    </main>
  );
}
