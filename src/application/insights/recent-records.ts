/**
 * Recent records (spec 015 FR-001/003): one entry per exercise whose record
 * for some metric was set in the last 30 days, newest first, at most 7.
 * The metric is the first of `availableMetrics` with such a record.
 */
import { buildProgressionSeries } from '@/application/progression/progression-series';
import type { ProgressionMetric } from '@/application/progression/progression-series';
import { mostRecentNumericLoad } from '@/application/progression/most-recent-load';
import { sessionTonnage } from '@/application/progression/tonnage';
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

function unitOf(
  session: Session,
  exerciseId: ExerciseId,
  metric: ProgressionMetric,
): RecordUnit {
  if (metric === 'repsAtLoad') return 'reps';
  const sets = session.blocks.flatMap((block) =>
    block.exercises
      .filter((entry) => entry.exerciseId === exerciseId)
      .flatMap((entry) => entry.sets),
  );
  return sessionTonnage(sets.filter((set) => set.setKind !== 'warmUp')).unit;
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
    const points = seriesFor(metric).chartPoints;
    const record = points.find((point) => point.isPersonalRecord);
    if (record?.value === undefined) continue;
    if (!isWithinRecencyWindow(record.dateTime, asOf)) continue;

    const measured = points.filter((point) => point.value !== undefined);
    measured.reverse();
    const recordAt = measured.indexOf(record);
    const from = Math.max(
      0,
      Math.min(measured.length - TREND_POINTS, recordAt),
    );
    const session = past.find((s) => s.id === record.sessionId)!;

    return {
      exerciseId: exercise.id,
      exerciseName: exercise.canonicalName,
      metric,
      value: record.value,
      unit: unitOf(session, exercise.id, metric),
      dateAchieved: record.dateTime,
      sessionId: record.sessionId,
      trend: measured.slice(from).map((point) => point.value!),
      recordIndex: recordAt - from,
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
