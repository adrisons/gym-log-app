/**
 * Recent records (spec 015 FR-001/003): one entry per exercise whose record
 * for some metric was set in the last 30 days, newest first, at most 7.
 * The metric is the first of `availableMetrics` with such a record.
 */
import { buildProgressionSeries } from '@/application/progression/progression-series';
import type { ProgressionMetric } from '@/application/progression/progression-series';
import { mostRecentNumericLoad } from '@/application/progression/most-recent-load';
import type { Session } from '@/domain/session';
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId, SessionId } from '@/domain/ids';

const RECENCY_WINDOW_DAYS = 30;
const MAX_RECORDS = 7;
const TREND_POINTS = 10;
const MILLISECONDS_PER_DAY = 1000 * 60 * 60 * 24;

export type RecordUnit = 'kg' | 'lb' | 'reps';

export interface RecentRecordEntry {
  exerciseId: ExerciseId;
  exerciseName: string;
  metric: ProgressionMetric;
  value: number;
  unit: RecordUnit;
  dateAchieved: string;
  sessionId: SessionId;
  /** The metric over the latest sessions, oldest first, including the record. */
  trend: number[];
  /** Position of the record within `trend`. */
  recordIndex: number;
}

function isWithinRecencyWindow(dateTime: string, asOf: Date): boolean {
  const days =
    (asOf.getTime() - new Date(dateTime).getTime()) / MILLISECONDS_PER_DAY;
  return days >= 0 && days <= RECENCY_WINDOW_DAYS;
}

function recordFor(
  exercise: Exercise,
  sessions: Session[],
  asOf: Date,
): RecentRecordEntry | undefined {
  // Sessions dated after today can't have set anything yet.
  const past = sessions.filter(
    (session) => new Date(session.dateTime).getTime() <= asOf.getTime(),
  );
  if (past.length < 2) return undefined;

  const fixedLoadValue = mostRecentNumericLoad(past, exercise.id);
  const seriesFor = (metric: ProgressionMetric) =>
    buildProgressionSeries(past, exercise.id, metric, 'all', fixedLoadValue);

  for (const metric of seriesFor('topLoad').availableMetrics) {
    // Newest first.
    const series = seriesFor(metric);
    const points = series.chartPoints;
    const record = points.find((point) => point.isPersonalRecord);
    if (record?.value === undefined) continue;
    if (!isWithinRecencyWindow(record.dateTime, asOf)) continue;

    const measured = points.filter((point) => point.value !== undefined);
    measured.reverse();
    // The latest points, the record taking the oldest one's place if it
    // would otherwise be left out.
    const latest = measured.slice(-TREND_POINTS);
    const trend = latest.includes(record)
      ? latest
      : [record, ...latest.slice(1)];

    return {
      exerciseId: exercise.id,
      exerciseName: exercise.canonicalName,
      metric,
      value: record.value,
      // Tonnage of an exercise with no numeric load counts reps.
      unit: metric === 'repsAtLoad' ? 'reps' : (series.unit ?? 'reps'),
      dateAchieved: record.dateTime,
      sessionId: record.sessionId,
      trend: trend.map((point) => point.value!),
      recordIndex: trend.indexOf(record),
    };
  }
  return undefined;
}

export function buildRecentRecords(
  exercisesWithAllSessions: { exercise: Exercise; sessions: Session[] }[],
  asOf: Date = new Date(),
): RecentRecordEntry[] {
  return exercisesWithAllSessions
    .map(({ exercise, sessions }) => recordFor(exercise, sessions, asOf))
    .filter((entry) => entry !== undefined)
    .sort(
      (a, b) =>
        new Date(b.dateAchieved).getTime() -
          new Date(a.dateAchieved).getTime() ||
        a.exerciseName.localeCompare(b.exerciseName),
    )
    .slice(0, MAX_RECORDS);
}
