/**
 * The exercises that this device and an import file both have under the same
 * name but different ids (spec 020 FR-005). Every installation gives its
 * sample exercises ids of its own, so a backup restored on another one brings
 * a second "Bench Press".
 */
import { usedExerciseIds } from '@/application/logging/exercise-references';
import type { ExerciseReplacement } from '@/application/ports/storage-port';
import type { Exercise } from '@/domain/exercise';
import { normalize } from '@/shared/fuzzy-match';
import type { ExportFile } from './export-file';
import type { LocalImportSnapshot } from './import-preview';

export interface DuplicateExercise extends ExerciseReplacement {
  /** As the file has it: the one that stays. */
  name: string;
}

export interface DuplicateExercises {
  /** Nothing on this device refers to them, so the file's take their place. */
  unused: DuplicateExercise[];
  /** Merging them is the user's decision. */
  used: DuplicateExercise[];
}

const contentsOf = ({
  sessions,
  loggingDraft,
}: Pick<LocalImportSnapshot, 'sessions' | 'loggingDraft'>) =>
  loggingDraft ? [...sessions, loggingDraft] : sessions;

export function findDuplicateExercises(
  local: Pick<LocalImportSnapshot, 'sessions' | 'exercises' | 'loggingDraft'>,
  file: ExportFile,
): DuplicateExercises {
  const { exerciseCatalogue: incoming, sessions, loggingDraft } = file;
  const usedInFile = usedExerciseIds(contentsOf({ sessions, loggingDraft }));
  // The file may hold two with the same name itself: the one with a history
  // is the one to keep adding to.
  const byName = new Map<string, Exercise>();
  for (const exercise of incoming) {
    const name = normalize(exercise.canonicalName);
    const known = byName.get(name);
    if (!known || (!usedInFile.has(known.id) && usedInFile.has(exercise.id))) {
      byName.set(name, exercise);
    }
  }
  byName.delete('');

  const incomingIds = new Set(incoming.map(({ id }) => id));
  const usedHere = usedExerciseIds(contentsOf(local));
  const duplicates: DuplicateExercises = { unused: [], used: [] };
  for (const { id, canonicalName } of local.exercises) {
    const into = byName.get(normalize(canonicalName));
    if (!into || incomingIds.has(id)) continue;
    duplicates[usedHere.has(id) ? 'used' : 'unused'].push({
      name: into.canonicalName,
      from: id,
      into: into.id,
    });
  }
  return duplicates;
}
