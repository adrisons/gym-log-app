/**
 * Exercises nobody has used (spec 015 FR-009): referred to by no session
 * and not by the pending draft, and created more than 7 days ago. One with
 * no creation date predates its recording, so it counts as old (ADR-0038).
 */
import type { Exercise } from '@/domain/exercise';
import { usedExerciseIds } from '@/application/logging/exercise-references';
import type { WithExerciseEntries } from '@/application/logging/exercise-references';

const MIN_AGE_MILLISECONDS = 7 * 24 * 60 * 60 * 1000;

export function findUnusedExercises(
  exercises: Exercise[],
  contents: WithExerciseEntries[],
  asOf: Date = new Date(),
): Exercise[] {
  // One pass over the history, however long the catalogue is.
  const used = usedExerciseIds(contents);
  return exercises.filter(
    (exercise) =>
      (exercise.createdAt === undefined ||
        asOf.getTime() - new Date(exercise.createdAt).getTime() >
          MIN_AGE_MILLISECONDS) &&
      !used.has(exercise.id),
  );
}
