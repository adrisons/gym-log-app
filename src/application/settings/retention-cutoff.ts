/**
 * FR-006a/FR-009a: the quick-option cutoff date arithmetic and the
 * start-of-day normalization every cutoff (quick option or explicit date)
 * resolves to before `StoragePort.deleteSessionsBefore` is called.
 */
import { monthsBefore } from '@/application/date-range';

/**
 * `from`, minus `months` calendar months, clamped (not overflowed) to the
 * target month's last valid day, with the time zeroed to local
 * start-of-day (FR-009a — every cutoff is a calendar day, never a
 * timestamp).
 */
export function cutoffMonthsAgo(from: Date, months: number): Date {
  return startOfDay(monthsBefore(from, months));
}

/** Zeroes `date`'s time to local start-of-day (FR-009a), without mutating
 * the input. */
export function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}
