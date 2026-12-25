/**
 * What merging or deleting an exercise does to whatever refers to it: a
 * session or a logging draft, both of which hold exercise entries inside
 * blocks. Shared by the logging store and every storage adapter (spec 011
 * FR-008), so the outcome never depends on where the data lives.
 */
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId } from '@/domain/ids';

interface WithExerciseEntries {
  blocks: { exercises: { exerciseId: ExerciseId }[] }[];
}

export function referencesExercise(
  content: WithExerciseEntries,
  exerciseId: ExerciseId,
): boolean {
  return content.blocks.some((block) =>
    block.exercises.some((entry) => entry.exerciseId === exerciseId),
  );
}

/** Points every entry of `fromId` at `toId`, keeping its sets. */
export function repointExercise<T extends WithExerciseEntries>(
  content: T,
  fromId: ExerciseId,
  toId: ExerciseId,
): T {
  return {
    ...content,
    blocks: content.blocks.map((block) => ({
      ...block,
      exercises: block.exercises.map((entry) =>
        entry.exerciseId === fromId ? { ...entry, exerciseId: toId } : entry,
      ),
    })),
  };
}

/** Removes every entry of `exerciseId` with its sets. A block left empty
 * stays (spec 001 FR-017). */
export function pruneExercise<T extends WithExerciseEntries>(
  content: T,
  exerciseId: ExerciseId,
): T {
  return {
    ...content,
    blocks: content.blocks.map((block) => ({
      ...block,
      exercises: block.exercises.filter(
        (entry) => entry.exerciseId !== exerciseId,
      ),
    })),
  };
}

/** The exercise that remains after a merge: its own name and defaults, plus
 * the other's name as an alias (spec 001 FR-017). */
export function absorbExercise(survivor: Exercise, loser: Exercise): Exercise {
  return {
    ...survivor,
    aliases: [...survivor.aliases, loser.canonicalName],
  };
}
