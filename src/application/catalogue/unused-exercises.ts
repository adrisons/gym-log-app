/**
 * Exercises nobody has used (spec 015 FR-009): referred to by no session
 * and not by the pending draft, and created more than 7 days ago. One with
 * no creation date predates its recording, so it counts as old (ADR-0037).
 */
import { referencesExercise } from '@/application/logging/exercise-references';
import type { Exercise } from '@/domain/exercise';

const MIN_AGE_MILLISECONDS = 7 * 24 * 60 * 60 * 1000;

type Content = Parameters<typeof referencesExercise>[0];

export function findUnusedExercises(
  exercises: Exercise[],
  contents: Content[],
  asOf: Date = new Date(),
): Exercise[] {
  return exercises.filter(
    (exercise) =>
      (exercise.createdAt === undefined ||
        asOf.getTime() - new Date(exercise.createdAt).getTime() >
          MIN_AGE_MILLISECONDS) &&
      !contents.some((content) => referencesExercise(content, exercise.id)),
  );
}
