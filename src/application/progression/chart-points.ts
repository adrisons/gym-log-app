/**
 * How many points a chart draws (spec 024 FR-002; `docs/requirements.md`
 * FR-8). A long history keeps one point per recent session and groups the
 * older ones by period, each group drawn as its best session.
 */
import { monthsBefore } from '@/application/date-range';
import type { ProgressionChartPoint } from './progression-series';

/** Up to this many, every session has its point. */
export const MAX_CHART_POINTS = 60;
/** Three years of months. Counted apart from the recent points, or training
 * every day would group the older history into years. */
export const MAX_OLDER_POINTS = 36;
const RECENT_MONTHS = 3;

export type ChartPeriod = 'month' | 'quarter' | 'year';

export type MeasuredPoint = ProgressionChartPoint & { value: number };

export interface GroupedChartPoints {
  /** Newest first, as given. */
  points: MeasuredPoint[];
  /** The period behind each older point; absent when every session has one. */
  period: ChartPeriod | undefined;
}

const PERIOD_MONTHS: Record<ChartPeriod, number> = {
  month: 1,
  quarter: 3,
  year: 12,
};

/** The local calendar period `dateTime` falls in. */
function periodKey(dateTime: string, period: ChartPeriod): string {
  const date = new Date(dateTime);
  return `${date.getFullYear()}-${Math.floor(date.getMonth() / PERIOD_MONTHS[period])}`;
}

/** The personal record always stands for its group; otherwise the first
 * session to reach the group's highest value, as for records (§5.8). */
function standsFor(older: MeasuredPoint, newer: MeasuredPoint): MeasuredPoint {
  if (older.isPersonalRecord) return older;
  if (newer.isPersonalRecord) return newer;
  return newer.value > older.value ? newer : older;
}

function bestPerPeriod(
  newestFirst: MeasuredPoint[],
  period: ChartPeriod,
): MeasuredPoint[] {
  const best = new Map<string, MeasuredPoint>();
  for (let i = newestFirst.length - 1; i >= 0; i--) {
    const point = newestFirst[i]!;
    const key = periodKey(point.dateTime, period);
    const current = best.get(key);
    best.set(key, current ? standsFor(current, point) : point);
  }
  return [...best.values()].reverse();
}

/** `newestFirst` in reverse date order. */
export function groupChartPoints(
  newestFirst: MeasuredPoint[],
  asOf: Date = new Date(),
): GroupedChartPoints {
  if (newestFirst.length <= MAX_CHART_POINTS) {
    return { points: newestFirst, period: undefined };
  }
  const from = monthsBefore(asOf, RECENT_MONTHS);
  const recent = newestFirst.filter(
    (point) => Date.parse(point.dateTime) >= from.getTime(),
  );
  const older = newestFirst.slice(recent.length);

  let period: ChartPeriod = 'month';
  let grouped = bestPerPeriod(older, period);
  for (const coarser of ['quarter', 'year'] as const) {
    if (grouped.length <= MAX_OLDER_POINTS) break;
    period = coarser;
    grouped = bestPerPeriod(older, period);
  }
  return {
    points: [...recent, ...grouped],
    // Nothing was merged: every session still has its point.
    period: grouped.length < older.length ? period : undefined,
  };
}
