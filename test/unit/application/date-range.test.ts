import { describe, expect, it } from 'vitest';
import {
  FULL_RANGE,
  isInFuture,
  lastMonthsRange,
  monthsBefore,
  untilNowRange,
} from '@/application/date-range';
import { InMemoryStorage } from '../../support';
import { createSession } from '@/domain/session';
import type { SessionId } from '@/domain/ids';

const DAY = 24 * 60 * 60 * 1000;

async function storageWith(...dates: Date[]) {
  const storage = new InMemoryStorage();
  for (const date of dates) {
    const dateTime = date.toISOString();
    await storage.saveSession(
      createSession({
        id: dateTime as SessionId,
        dateTime,
        notes: '',
        blocks: [],
      }),
    );
  }
  return storage;
}

describe('FULL_RANGE and untilNowRange (spec 021 FR-001)', () => {
  it('differ only in the sessions still to come', async () => {
    const past = new Date(Date.now() - DAY);
    const old = new Date('1987-05-01T10:00:00.000Z');
    const tomorrow = new Date(Date.now() + DAY);
    const storage = await storageWith(old, past, tomorrow);

    const ids = async (range: typeof FULL_RANGE) =>
      (await storage.listSessions(range)).map(({ id }) => id);
    expect(await ids(FULL_RANGE)).toEqual(
      [old, past, tomorrow].map((date) => date.toISOString()),
    );
    expect(await ids(untilNowRange())).toEqual(
      [old, past].map((date) => date.toISOString()),
    );
  });
});

describe('isInFuture (spec 021 FR-002)', () => {
  it('compares instants, whatever the time zone they are written in', () => {
    const now = new Date('2026-12-28T10:00:00.000Z');
    expect(isInFuture('2026-12-28T10:00:01.000Z', now)).toBe(true);
    expect(isInFuture('2026-12-28T10:00:00.000Z', now)).toBe(false);
    expect(isInFuture('2026-12-28T11:30:00.000+02:00', now)).toBe(false);
  });
});

describe('monthsBefore', () => {
  it.each([
    [[2026, 4, 31], 3, [2026, 1, 28]],
    [[2024, 4, 31], 3, [2024, 1, 29]],
    [[2026, 11, 31], 6, [2026, 5, 30]],
    [[2024, 1, 29], 12, [2023, 1, 28]],
    [[2026, 1, 15], 3, [2025, 10, 15]],
  ] as const)('%j less %i months is %j', (from, months, expected) => {
    const at = (date: readonly [number, number, number]) =>
      new Date(...date, 18, 30);
    expect(monthsBefore(at(from), months)).toEqual(at(expected));
  });
});

describe('lastMonthsRange', () => {
  it('spans exactly the requested number of calendar months back from now', () => {
    for (const months of [3, 6, 12] as const) {
      const range = lastMonthsRange(months);
      const to = new Date(range.to);
      const expectedFrom = monthsBefore(to, months);
      expect(new Date(range.from).getTime()).toBeCloseTo(
        expectedFrom.getTime(),
        -2,
      );
    }
  });
});
