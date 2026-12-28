import { describe, expect, it } from 'vitest';
import { groupSessionsByExercise } from '@/application/insights/sessions-by-exercise';
import type { Exercise } from '@/domain/exercise';
import type { Session } from '@/domain/session';

const exercise = (id: string) => ({ id }) as Exercise;

/** A session with one block per id, so an id can repeat. */
const session = (id: string, ...exerciseIds: string[]) =>
  ({
    id,
    blocks: exerciseIds.map((exerciseId) => ({
      exercises: [{ exerciseId }],
    })),
  }) as unknown as Session;

describe('groupSessionsByExercise (spec 024 FR-003)', () => {
  it('lists every exercise with its sessions, once each and in order', () => {
    const [squat, press, row] = ['squat', 'press', 'row'].map(exercise);
    const first = session('1', 'squat', 'press', 'squat');
    const second = session('2', 'squat', 'gone');

    expect(
      groupSessionsByExercise([first, second], [squat!, press!, row!]),
    ).toEqual([
      { exercise: squat, sessions: [first, second] },
      { exercise: press, sessions: [first] },
      { exercise: row, sessions: [] },
    ]);
  });
});
