/**
 * What `mergeExercises`/`deleteExerciseCascade` do to a record that lists
 * exercises: a `Session` or the pending `LoggingDraft` (spec 001
 * contracts/storage-port-extension.md §1). Shared by
 * `IndexedDbStorageAdapter` and `FileSystemStorageAdapter` — pure
 * functions with no storage API involved, so there is nothing
 * adapter-specific about them. `InMemoryStorageAdapter` keeps its own
 * private copy (spec 001/002, predates this module).
 */
import type { ExerciseId } from '../domain/ids';

interface ExerciseReferences {
  blocks: { exercises: { exerciseId: ExerciseId }[] }[];
}

export function referencesExercise(
  record: ExerciseReferences,
  exerciseId: ExerciseId,
): boolean {
  return record.blocks.some((block) =>
    block.exercises.some((entry) => entry.exerciseId === exerciseId),
  );
}

export function repointExercise<T extends ExerciseReferences>(
  record: T,
  fromId: ExerciseId,
  toId: ExerciseId,
): T {
  return {
    ...record,
    blocks: record.blocks.map((block) => ({
      ...block,
      exercises: block.exercises.map((entry) =>
        entry.exerciseId === fromId ? { ...entry, exerciseId: toId } : entry,
      ),
    })),
  };
}

export function pruneExercise<T extends ExerciseReferences>(
  record: T,
  exerciseId: ExerciseId,
): T {
  return {
    ...record,
    blocks: record.blocks.map((block) => ({
      ...block,
      exercises: block.exercises.filter(
        (entry) => entry.exerciseId !== exerciseId,
      ),
    })),
  };
}
