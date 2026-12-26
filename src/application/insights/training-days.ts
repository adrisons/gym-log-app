/**
 * The trained-days chart (spec 015 FR-005): sets recorded per day over the
 * last 30 days, per week over the last 26, or per month over the last 12.
 */
import type { Session } from '@/domain/session';

export type TrainingRange = '1m' | '6m' | '1y';

export interface TrainingBucket {
  /** First local day the bar covers. */
  start: Date;
  sets: number;
  daysTrained: number;
}

export interface TrainingDays {
  range: TrainingRange;
  buckets: TrainingBucket[];
  daysTrained: number;
}

type FirstDayOfWeek = 'monday' | 'sunday';

const BUCKET_COUNT: Record<TrainingRange, number> = {
  '1m': 30,
  '6m': 26,
  '1y': 12,
};

function day(date: Date, offset = 0): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

function bucketStart(
  date: Date,
  range: TrainingRange,
  firstDayOfWeek: FirstDayOfWeek,
): Date {
  if (range === '1m') return day(date);
  if (range === '1y') return new Date(date.getFullYear(), date.getMonth(), 1);
  const first = firstDayOfWeek === 'monday' ? 1 : 0;
  return day(date, -((date.getDay() - first + 7) % 7));
}

function step(start: Date, range: TrainingRange, back: number): Date {
  if (range === '1y') {
    return new Date(start.getFullYear(), start.getMonth() - back, 1);
  }
  return day(start, -back * (range === '6m' ? 7 : 1));
}

function setCount(session: Session): number {
  return session.blocks
    .flatMap((block) => block.exercises)
    .reduce((total, entry) => total + entry.sets.length, 0);
}

export function buildTrainingDays(
  sessions: Session[],
  range: TrainingRange,
  firstDayOfWeek: FirstDayOfWeek = 'monday',
  asOf: Date = new Date(),
): TrainingDays {
  const latest = bucketStart(asOf, range, firstDayOfWeek);
  const count = BUCKET_COUNT[range];
  const buckets = Array.from({ length: count }, (_, i) => ({
    start: step(latest, range, count - 1 - i),
    sets: 0,
    days: new Set<number>(),
  }));
  const byStart = new Map(buckets.map((b) => [b.start.getTime(), b]));
  const today = day(asOf).getTime();

  for (const session of sessions) {
    const date = day(new Date(session.dateTime));
    if (date.getTime() > today) continue;
    const bucket = byStart.get(
      bucketStart(date, range, firstDayOfWeek).getTime(),
    );
    if (!bucket) continue;
    bucket.sets += setCount(session);
    bucket.days.add(date.getTime());
  }

  return {
    range,
    buckets: buckets.map(({ start, sets, days }) => ({
      start,
      sets,
      daysTrained: days.size,
    })),
    daysTrained: buckets.reduce((total, b) => total + b.days.size, 0),
  };
}
