import { describe, expect, it } from 'vitest';
import {
  groupChartPoints,
  MAX_CHART_POINTS,
  MAX_OLDER_POINTS,
} from '@/application/progression/chart-points';
import type { MeasuredPoint } from '@/application/progression/chart-points';
import type { SessionId } from '@/domain/ids';

const ASOF = new Date(2026, 5, 15, 12);

/** Local noon, `daysAgo` before `ASOF`. */
function point(
  daysAgo: number,
  value: number,
  isPersonalRecord = false,
): MeasuredPoint {
  const date = new Date(2026, 5, 15 - daysAgo, 12);
  return {
    sessionId: `s-${daysAgo}` as SessionId,
    dateTime: date.toISOString(),
    value,
    isPersonalRecord,
  };
}

/** One point every `every` days, newest first. */
function history(count: number, every: number): MeasuredPoint[] {
  return Array.from({ length: count }, (_, i) => point(i * every, 100));
}

const monthOf = (p: MeasuredPoint) => p.dateTime.slice(0, 7);
const threeMonthsAgo = new Date(2026, 2, 15, 12).getTime();

describe('groupChartPoints (spec 024 FR-002)', () => {
  it('keeps every point of a short history, however old', () => {
    const points = history(MAX_CHART_POINTS, 30);
    expect(groupChartPoints(points, ASOF)).toEqual({
      points,
      period: undefined,
    });
  });

  it('keeps recent sessions and gives older months one point each', () => {
    const points = history(120, 3); // about a year
    const grouped = groupChartPoints(points, ASOF);

    const recent = points.filter(
      (p) => Date.parse(p.dateTime) >= threeMonthsAgo,
    );
    expect(grouped.period).toBe('month');
    expect(grouped.points.slice(0, recent.length)).toEqual(recent);
    const older = grouped.points.slice(recent.length);
    expect(new Set(older.map(monthOf)).size).toBe(older.length);
    expect(grouped.points.length).toBeLessThanOrEqual(MAX_CHART_POINTS);
  });

  it('keeps the first days of March as recent on 31 May', () => {
    const asOf = new Date(2026, 4, 31, 12);
    const on = (month: number, day: number): MeasuredPoint => ({
      sessionId: `${month}-${day}` as SessionId,
      dateTime: new Date(2026, month, day, 12).toISOString(),
      value: 100,
      isPersonalRecord: false,
    });
    const march = [on(2, 2), on(2, 1)];
    const older = Array.from({ length: 60 }, (_, i) => on(1, 27 - (i % 27)));
    const grouped = groupChartPoints([...march, ...older], asOf);
    expect(grouped.points.slice(0, 2)).toEqual(march);
  });

  it('stays newest first', () => {
    const times = groupChartPoints(history(400, 3), ASOF).points.map((p) =>
      Date.parse(p.dateTime),
    );
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it('draws the best session of a period, the first to reach it', () => {
    const points = history(100, 1);
    // All in January 2026, older than 3 months.
    const january = [point(140, 110), point(145, 130), point(150, 130)];
    const grouped = groupChartPoints([...points, ...january], ASOF);

    expect(
      grouped.points.filter((p) => p.dateTime.startsWith('2026-01')),
    ).toEqual([january[2]]);
  });

  it('takes the least assistance as the best of assisted work', () => {
    const grouped = groupChartPoints(
      [...history(100, 1), point(140, -5), point(150, -20)],
      ASOF,
    );
    expect(grouped.points.at(-1)!.value).toBe(-5);
  });

  it('never loses the personal record, even to a later tie', () => {
    const record = point(150, 130, true);
    const grouped = groupChartPoints(
      // The later one is higher only in the last decimals.
      [...history(100, 1), point(140, 130.0000000001), record],
      ASOF,
    );
    expect(grouped.points).toContain(record);
  });

  it('widens the period until the points fit', () => {
    expect(groupChartPoints(history(400, 7), ASOF).period).toBe('quarter');
    const decades = groupChartPoints(history(1000, 7), ASOF);
    expect(decades.period).toBe('year');
    // 13 recent weeks, and at most 36 older points (19 years here).
    expect(decades.points.length).toBeLessThanOrEqual(13 + MAX_OLDER_POINTS);
  });

  it('keeps older months however many recent sessions there are', () => {
    const grouped = groupChartPoints(history(400, 1), ASOF);
    expect(grouped.period).toBe('month');
    expect(grouped.points.length).toBeGreaterThan(MAX_CHART_POINTS);
  });

  it('says nothing is grouped when every session keeps its point', () => {
    // Many recent sessions, and older ones a month apart.
    const points = [
      ...history(70, 1),
      point(150, 1),
      point(180, 2),
      point(210, 3),
    ];
    const grouped = groupChartPoints(points, ASOF);
    expect(grouped.points).toHaveLength(points.length);
    expect(grouped.period).toBeUndefined();
  });
});
