/**
 * Keeping one window's version of a workout over another's can name an
 * exercise that was merged or deleted there (spec 022 FR-006). A merged one is
 * pointed at the exercise that took its name; a deleted one is stored again.
 * Either way, no saved workout names one that doesn't exist.
 */
import type {
  ExerciseReplacement,
  StoragePort,
} from '@/application/ports/storage-port';
import {
  usedExerciseIds,
  type WithExerciseEntries,
} from '@/application/logging/exercise-references';
import { settleImportedCategories } from '@/application/catalogue/categories';
import { normalize } from '@/shared/fuzzy-match';
import type { Exercise } from '@/domain/exercise';

/** `known` holds the exercises as this window has seen them. Returns the ones
 * `content` has to name differently. */
export async function restoreNamedExercises(
  storage: StoragePort,
  content: WithExerciseEntries,
  known: Exercise[],
): Promise<ExerciseReplacement[]> {
  const used = usedExerciseIds([content]);
  const catalogue = await storage.listExercises();
  const stored = new Set(catalogue.map(({ id }) => id));
  const gone = new Map(
    known
      .filter(({ id }) => used.has(id) && !stored.has(id))
      .map((exercise) => [exercise.id, exercise]),
  );
  const replaced: ExerciseReplacement[] = [];
  const missing: Exercise[] = [];
  for (const exercise of gone.values()) {
    const name = normalize(exercise.canonicalName);
    const into = catalogue.find((other) =>
      [other.canonicalName, ...other.aliases].some(
        (alias) => normalize(alias) === name,
      ),
    );
    if (into) replaced.push({ from: exercise.id, into: into.id });
    else missing.push(exercise);
  }
  if (missing.length > 0) {
    await storage.changeExercises((current) => {
      const ids = new Set(current.map(({ id }) => id));
      return settleImportedCategories(
        missing.filter(({ id }) => !ids.has(id)),
        current,
      );
    });
  }
  return replaced;
}

/** The exercises of `catalogue` that `content` names, to restore them later
 * even if the catalogue is read again meanwhile. */
export function namedExercises(
  content: WithExerciseEntries,
  catalogue: Exercise[],
): Exercise[] {
  const used = usedExerciseIds([content]);
  return catalogue.filter(({ id }) => used.has(id));
}
