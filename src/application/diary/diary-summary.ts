/**
 * Per-session diary summary (spec 004 FR-002, data-model.md "Derived:
 * Diary summary"). Never stored — recomputed from the current state of
 * the session and the catalogue on every read, so a later rename/merge or
 * category edit changes past sessions' displayed summary on next
 * read (spec.md Edge Cases).
 */
import type { Session } from '@/domain/session';
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId, SessionId } from '@/domain/ids';
import { buildCategoryShares } from './category-shares';
import type { CategoryShare } from './category-shares';

export interface DiarySessionSummary {
  sessionId: SessionId;
  dateTime: string;
  /** The workout's own name, if it has one (ADR-0018). */
  name?: string;
  mainExerciseNames: string[];
  /** Empty when no exercise has a category (spec 016 FR-006). */
  categories: CategoryShare[];
}

export function buildDiarySessionSummary(
  session: Session,
  exercisesById: Map<ExerciseId, Exercise>,
): DiarySessionSummary {
  const seenExerciseIds = new Set<ExerciseId>();
  const mainExerciseNames: string[] = [];
  const exercises: Exercise[] = [];

  for (const block of session.blocks) {
    for (const entry of block.exercises) {
      if (!seenExerciseIds.has(entry.exerciseId)) {
        seenExerciseIds.add(entry.exerciseId);
        const exercise = exercisesById.get(entry.exerciseId);
        if (exercise) {
          mainExerciseNames.push(exercise.canonicalName);
          exercises.push(exercise);
        }
      }
    }
  }

  return {
    sessionId: session.id,
    dateTime: session.dateTime,
    ...(session.name !== undefined ? { name: session.name } : {}),
    mainExerciseNames,
    categories: buildCategoryShares(exercises),
  };
}
