/**
 * Exercises nobody has used (spec 015 FR-009): referred to by no session
 * and not by the pending draft, and created more than 7 days ago. One with
 * no creation date predates its recording, so it counts as old (ADR-0038).
 */
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId } from '@/domain/ids';

const MIN_AGE_MILLISECONDS = 7 * 24 * 60 * 60 * 1000;

interface Content {
  blocks: { exercises: { exerciseId: ExerciseId }[] }[];
}

export function findUnusedExercises(
  exercises: Exercise[],
  contents: Content[],
  asOf: Date = new Date(),
): Exercise[] {
  // One pass over the history, however long the catalogue is.
  const used = new Set(
    contents.flatMap((content) =>
      content.blocks.flatMap((block) =>
        block.exercises.map((entry) => entry.exerciseId),
      ),
    ),
  );
  return exercises.filter(
    (exercise) =>
      (exercise.createdAt === undefined ||
        asOf.getTime() - new Date(exercise.createdAt).getTime() >
          MIN_AGE_MILLISECONDS) &&
      !used.has(exercise.id),
  );
}
