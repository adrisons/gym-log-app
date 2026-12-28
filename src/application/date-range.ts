/**
 * `DateRange` helpers for `StoragePort.listSessions`, whose `range` param
 * is mandatory: there is no unbounded "list all" overload.
 */

import type { DateRange } from '@/application/ports/storage-port';

/** Every session stored, including any dated after today. What the diary, an
 * export or a check of what is stored reads (spec 021 FR-001). */
export const FULL_RANGE: DateRange = {
  from: '0000-01-01T00:00:00.000Z',
  to: '9999-12-31T23:59:59.999Z',
};

/** Every session that has already taken place. A workout dated later is not
 * evidence of progress yet, so Insights and the progression read this. */
export function untilNowRange(): DateRange {
  return { from: FULL_RANGE.from, to: new Date().toISOString() };
}

/** Whether a session's date-time is still to come. */
export function isInFuture(dateTime: string, now: Date = new Date()): boolean {
  return Date.parse(dateTime) > now.getTime();
}

/**
 * A range spanning `months` calendar months back from now (spec 004
 * FR-019's 3/6/12-month chart range options).
 */
export function lastMonthsRange(months: 3 | 6 | 12): DateRange {
  const to = new Date();
  const from = new Date(to);
  from.setMonth(from.getMonth() - months);
  return { from: from.toISOString(), to: to.toISOString() };
}
