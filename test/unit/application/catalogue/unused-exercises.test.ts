import { describe, expect, it } from 'vitest';
import { findUnusedExercises } from '@/application/catalogue/unused-exercises';
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId } from '@/domain/ids';

const NOW = new Date('2026-12-26T12:00:00.000Z');

const exercise = (id: string, createdAt?: string): Exercise => ({
  id: id as ExerciseId,
  canonicalName: id,
  aliases: [],
  defaultLoadType: 'weight',
  defaultVolumeKind: 'reps',
  trackEffort: false,
  unilateral: false,
  discipline: 'Strength',
  ...(createdAt ? { createdAt } : {}),
});

describe('findUnusedExercises (spec 015 FR-009)', () => {
  it('returns those nobody refers to that are older than 7 days', () => {
    const exercises = [
      exercise('undated'),
      exercise('old', '2026-12-01T12:00:00.000Z'),
      exercise('recent', '2026-12-20T12:00:00.000Z'),
      exercise('used', '2026-12-01T12:00:00.000Z'),
    ];
    const contents = [
      { blocks: [{ exercises: [{ exerciseId: 'used' as ExerciseId }] }] },
    ];
    expect(
      findUnusedExercises(exercises, contents, NOW).map((e) => e.id),
    ).toEqual(['undated', 'old']);
  });
});
