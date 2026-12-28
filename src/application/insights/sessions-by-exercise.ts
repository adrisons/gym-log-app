/**
 * The history sorted by exercise, going through it once (spec 024 FR-003):
 * every Insights card starts from these groups.
 */
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId } from '@/domain/ids';
import type { Session } from '@/domain/session';

export interface ExerciseSessions {
  exercise: Exercise;
  /** Those that log the exercise, in the order given. */
  sessions: Session[];
}

/** One entry per exercise, in the catalogue's order, also with no session. */
export function groupSessionsByExercise(
  sessions: Session[],
  exercises: Exercise[],
): ExerciseSessions[] {
  const byId = new Map<ExerciseId, Session[]>(
    exercises.map((exercise) => [exercise.id, []]),
  );
  for (const session of sessions) {
    for (const block of session.blocks) {
      for (const entry of block.exercises) {
        const group = byId.get(entry.exerciseId);
        // Once per session, however often it logs the exercise.
        if (group && group[group.length - 1] !== session) group.push(session);
      }
    }
  }
  return exercises.map((exercise) => ({
    exercise,
    sessions: byId.get(exercise.id)!,
  }));
}
