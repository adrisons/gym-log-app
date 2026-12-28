import { describe, expect, it } from 'vitest';
import { describeSeries } from '@/presentation/progression/describe-series';
import { formatDiaryDate } from '@/presentation/design/format-date';

const at = (day: number, value: number) => ({
  date: `2026-01-0${day}T10:00:00.000Z`,
  value,
});
const on = (day: number) => formatDiaryDate(at(day, 0).date);

describe('the progression chart in words (spec 019 FR-004)', () => {
  it('says how many sessions, the first, the latest and the highest', () => {
    expect(describeSeries([at(1, 60), at(2, 82.5), at(3, 80)], 'kg')).toBe(
      `3 sessions. First: 60 kg on ${on(1)}. Latest: 80 kg on ${on(3)}. Highest: 82.5 kg on ${on(2)}.`,
    );
  });

  it('compares nothing with a single session', () => {
    expect(describeSeries([at(1, 8)], 'reps')).toBe(
      `1 session: 8 reps on ${on(1)}.`,
    );
  });

  it('dates a tied highest value by its first time', () => {
    expect(describeSeries([at(1, 60), at(2, 60)], 'kg')).toContain(
      `Highest: 60 kg on ${on(1)}.`,
    );
  });
});
