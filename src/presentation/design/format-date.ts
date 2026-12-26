/**
 * A fixed, locale-independent "12 Sep 2026" date form (ADR-0009), used
 * where a diary date needs to read the same regardless of the viewer's own
 * device locale. Built by hand from a fixed month-name table rather than
 * `Intl.DateTimeFormat`: CLDR's own short-month data isn't uniformly
 * 3-letter across locales (`en-GB`'s September abbreviates to "Sept", not
 * "Sep"), so no single `Intl` locale reliably produces this exact form —
 * the whole point here is one legible, unambiguous shape, not whatever a
 * locale happens to abbreviate to.
 */
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatDiaryDate(dateTime: string): string {
  const date = new Date(dateTime);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "December 2026" from the diary grouping's "2026-12" month key. */
export function formatMonthHeading(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  return `${MONTH_NAMES[Number(month) - 1]} ${year}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Fri", under the day of the month on a diary row. */
export function formatWeekday(dateTime: string): string {
  return WEEKDAYS[new Date(dateTime).getDay()]!;
}

/** "Today, 25 December · 18:40" — the date and time under a new session's
 * title; the year only when it isn't this one. */
export function formatSessionDateTime(
  dateTime: string,
  now: Date = new Date(),
): string {
  const date = new Date(dateTime);
  const today = date.toDateString() === now.toDateString();
  const year =
    date.getFullYear() === now.getFullYear() ? '' : ` ${date.getFullYear()}`;
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${today ? 'Today, ' : ''}${date.getDate()} ${MONTH_NAMES[date.getMonth()]}${year} · ${time}`;
}

/** "12 Dec", for a chart's axis. */
export function formatShortDate(dateTime: string | Date): string {
  const date = new Date(dateTime);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** "Dec 2026", a month's bar on the trained-days chart. */
export function formatShortMonth(date: Date): string {
  return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}
