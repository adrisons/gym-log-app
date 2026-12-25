import { describe, expect, it } from 'vitest';
import {
  absorbExercise,
  pruneExercise,
  referencesExercise,
  repointExercise,
} from '@/application/logging/exercise-references';
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId } from '@/domain/ids';

const id = (value: string) => value as ExerciseId;
const content = {
  notes: 'kept',
  blocks: [
    { exercises: [{ exerciseId: id('squat'), sets: [1, 2] }] },
    {
      exercises: [
        { exerciseId: id('bench'), sets: [3] },
        { exerciseId: id('squat'), sets: [4] },
      ],
    },
  ],
};

describe('exercise references (spec 011 FR-008)', () => {
  it('finds an exercise in any block', () => {
    expect(referencesExercise(content, id('bench'))).toBe(true);
    expect(referencesExercise(content, id('row'))).toBe(false);
  });

  it('repoints every entry, keeping its sets and everything else', () => {
    expect(repointExercise(content, id('squat'), id('row'))).toEqual({
      notes: 'kept',
      blocks: [
        { exercises: [{ exerciseId: 'row', sets: [1, 2] }] },
        {
          exercises: [
            { exerciseId: 'bench', sets: [3] },
            { exerciseId: 'row', sets: [4] },
          ],
        },
      ],
    });
  });

  it('prunes every entry and keeps a block left empty (spec 001 FR-017)', () => {
    expect(pruneExercise(content, id('squat')).blocks).toEqual([
      { exercises: [] },
      { exercises: [{ exerciseId: 'bench', sets: [3] }] },
    ]);
  });

  it('gives the survivor the other name as an alias, and nothing else', () => {
    const survivor = {
      id: id('squat'),
      canonicalName: 'Back squat',
      aliases: ['Squat'],
      unilateral: false,
    } as unknown as Exercise;
    const loser = {
      id: id('other'),
      canonicalName: 'BB squat',
      aliases: [],
      unilateral: true,
    } as unknown as Exercise;
    expect(absorbExercise(survivor, loser)).toEqual({
      ...survivor,
      aliases: ['Squat', 'BB squat'],
    });
  });
});
