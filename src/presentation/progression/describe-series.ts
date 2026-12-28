/**
 * The chart in words, for who can't see it (spec 019 FR-004). Fixed
 * templates around the plotted numbers (`docs/requirements.md` §5.6).
 */
import type { WeightUnit } from '@/application/progression/weight-unit';
import { formatDiaryDate } from '@/presentation/design/format-date';

export interface PlottedPoint {
  date: string;
  value: number;
}

/** `points` run from the oldest to the latest, and there is at least one. */
export function describeSeries(
  points: readonly PlottedPoint[],
  unit: WeightUnit | 'reps',
): string {
  const said = (point: PlottedPoint): string =>
    `${point.value} ${unit} on ${formatDiaryDate(point.date)}`;
  const first = points[0]!;
  if (points.length === 1) return `1 session: ${said(first)}.`;
  const highest = points.reduce((best, point) =>
    point.value > best.value ? point : best,
  );
  return `${points.length} sessions. First: ${said(first)}. Latest: ${said(points.at(-1)!)}. Highest: ${said(highest)}.`;
}
