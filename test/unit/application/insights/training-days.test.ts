import { describe, expect, it } from 'vitest';
import { buildTrainingDays } from '@/application/insights/training-days';
import { createSession } from '@/domain/session';
import { createBlock } from '@/domain/block';
import { createSet } from '@/domain/set';
import { createLoad } from '@/domain/load';
import { createVolume } from '@/domain/volume';
import type { ExerciseId, SessionId } from '@/domain/ids';

// A Saturday, at local noon.
const NOW = new Date(2026, 11, 26, 12);

function session(date: Date, sets: number) {
  return createSession({
    id: `s-${date.getTime()}` as SessionId,
    dateTime: date.toISOString(),
    notes: '',
    blocks: [
      createBlock({
        type: 'straightSets',
        exercises: [
          {
            exerciseId: 'ex' as ExerciseId,
            notes: '',
            sets: Array.from({ length: sets }, () =>
              createSet({
                volume: createVolume({ kind: 'reps', count: 5 }),
                load: createLoad({ kind: 'none' }),
                setKind: 'warmUp',
                completed: true,
              }),
            ),
          },
        ],
      }),
    ],
  });
}

describe('buildTrainingDays (spec 015 FR-005)', () => {
  const sessions = [
    session(new Date(2026, 11, 26, 9), 3),
    session(new Date(2026, 11, 26, 11), 2),
    session(new Date(2026, 11, 21, 9), 0),
    session(new Date(2026, 9, 1, 9), 4),
    session(new Date(2027, 0, 5, 9), 9),
  ];

  it('has one bar per day over 30 days, adding up the day’s sets', () => {
    const data = buildTrainingDays(sessions, '1m', 'monday', NOW);
    expect(data.buckets).toHaveLength(30);
    expect(data.daysTrained).toBe(2);
    expect(data.buckets.at(-1)).toMatchObject({ sets: 5, daysTrained: 1 });
    // A day with a session and no sets still counts.
    expect(data.buckets.at(-6)).toMatchObject({ sets: 0, daysTrained: 1 });
  });

  it('groups by week from the chosen first day', () => {
    const monday = buildTrainingDays(sessions, '6m', 'monday', NOW);
    expect(monday.buckets).toHaveLength(26);
    expect(monday.buckets.at(-1)!.start).toEqual(new Date(2026, 11, 21));
    expect(monday.buckets.at(-1)).toMatchObject({ sets: 5, daysTrained: 2 });
    const sunday = buildTrainingDays(sessions, '6m', 'sunday', NOW);
    expect(sunday.buckets.at(-1)!.start).toEqual(new Date(2026, 11, 20));
  });

  it('groups by calendar month over a year', () => {
    const data = buildTrainingDays(sessions, '1y', 'monday', NOW);
    expect(data.buckets).toHaveLength(12);
    expect(data.buckets[0]!.start).toEqual(new Date(2026, 0, 1));
    expect(data.buckets.at(-1)).toMatchObject({ sets: 5, daysTrained: 2 });
    expect(data.daysTrained).toBe(3);
  });
});
