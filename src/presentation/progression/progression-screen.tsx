/**
 * An exercise's detail (spec 004 FR-013..021, spec 017): its records, its
 * progression chart and its sessions, or a sentence when it has nothing
 * measurable. The rules live in `exercise-detail.ts`; this screen loads the
 * sessions and keeps the selected metric and range.
 */
import { useCallback, useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { requireStorage } from '@/application/storage-access';
import { allStoredDataRange } from '@/application/date-range';
import {
  buildExerciseDetail,
  exerciseSessionRows,
  openingMetric,
} from '@/application/progression/exercise-detail';
import type { ExerciseDetail } from '@/application/progression/exercise-detail';
import { buildProgressionSeries } from '@/application/progression/progression-series';
import type {
  ProgressionMetric,
  ProgressionRange,
} from '@/application/progression/progression-series';
import type {
  Exercise,
  ExerciseId,
  Session,
} from '@/application/logging/use-cases';
import { usePageTitle } from '@/presentation/nav/page-title';
import { useSetScreenTitle } from '@/presentation/nav/screen-title';
import { LoadFailed } from '@/presentation/errors/load-failed';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import { ExerciseRecords } from './exercise-records';
import { ProgressionList } from './progression-list';
import { ProgressionChart } from './progression-chart';
import './progression.css';

const UNAVAILABLE_TEXT = {
  noWorkingSets:
    'The detail isn’t available yet. Log a working set of this exercise to see its progression.',
  notMeasurable:
    'The detail isn’t available for this exercise. It needs sets with weight or reps.',
};

interface Loaded {
  exercise: Exercise | undefined;
  sessions: Session[];
}

export function ProgressionScreen() {
  const exerciseId = useParams<{ exerciseId: string }>()
    .exerciseId as ExerciseId;
  // Where it was opened from, and on which metric (spec 015 FR-007).
  const opened = (useLocation().state ?? {}) as {
    from?: string;
    metric?: ProgressionMetric;
  };
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  // The title is the screen's own large heading (ADR-0034).
  useSetScreenTitle('', opened.from ?? '/insights');

  const { failed, retry } = useScreenLoad(
    useCallback(async () => {
      const storage = requireStorage();
      const [exercise, sessions] = await Promise.all([
        storage.getExercise(exerciseId),
        storage.listSessions(allStoredDataRange()),
      ]);
      return () =>
        setLoaded({
          exercise,
          sessions: sessions.filter((session) =>
            session.blocks.some((block) =>
              block.exercises.some((entry) => entry.exerciseId === exerciseId),
            ),
          ),
        });
    }, [exerciseId]),
  );

  const detail = useMemo(
    () => loaded && buildExerciseDetail(loaded.sessions, exerciseId),
    [loaded, exerciseId],
  );

  usePageTitle(
    loaded || failed
      ? (loaded?.exercise?.canonicalName ?? 'Exercise detail')
      : undefined,
  );

  if (failed || !loaded) {
    return (
      <main className="screen progression-screen" aria-label="Exercise detail">
        {failed && <LoadFailed onRetry={retry} />}
      </main>
    );
  }

  return (
    <main className="screen progression-screen" aria-label="Exercise detail">
      {loaded.exercise && (
        <div className="session-heading">
          <h1 className="session-heading__title">
            {loaded.exercise.canonicalName}
          </h1>
        </div>
      )}
      {!loaded.exercise && (
        <p className="empty-text">
          The detail isn&rsquo;t available: this exercise is no longer in your
          catalogue.
        </p>
      )}
      {loaded.exercise && detail?.status === 'unavailable' && (
        <p className="empty-text">{UNAVAILABLE_TEXT[detail.reason]}</p>
      )}
      {loaded.exercise && detail?.status === 'available' && (
        <AvailableDetail
          exercise={loaded.exercise}
          sessions={loaded.sessions}
          detail={detail}
          askedMetric={opened.metric}
        />
      )}
    </main>
  );
}

function AvailableDetail({
  exercise,
  sessions,
  detail,
  askedMetric,
}: {
  exercise: Exercise;
  sessions: Session[];
  detail: Extract<ExerciseDetail, { status: 'available' }>;
  askedMetric: ProgressionMetric | undefined;
}) {
  const [chosenMetric, setMetric] = useState(askedMetric);
  // Checked on every render: a reload can change what the exercise offers.
  const metric = openingMetric(chosenMetric, detail.metrics);
  const [range, setRange] = useState<ProgressionRange>('all');

  const series = useMemo(
    () =>
      buildProgressionSeries(
        detail.sessions,
        exercise.id,
        metric,
        range,
        detail.fixedLoad,
      ),
    [detail, exercise.id, metric, range],
  );
  const rows = useMemo(
    () => exerciseSessionRows(sessions, exercise.id, detail.kind, series),
    [sessions, exercise.id, detail.kind, series],
  );

  return (
    <>
      <ExerciseRecords
        exerciseName={exercise.canonicalName}
        records={detail.records}
        facts={detail.facts}
        unit={detail.unit}
      />
      <ProgressionChart
        series={series}
        metrics={detail.metrics}
        metric={metric}
        range={range}
        showE1rmReason={
          detail.kind === 'weight' && !detail.metrics.includes('e1rm')
        }
        onMetricChange={setMetric}
        onRangeChange={setRange}
      />
      <ProgressionList rows={rows} />
    </>
  );
}
