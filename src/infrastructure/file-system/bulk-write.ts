/**
 * Changes that touch many files and must land completely or not at all (spec
 * 006 FR-011/FR-015, spec 010 FR-010, spec 014 FR-011). The File System
 * Access API has no transaction, so each one is first written to a journal
 * and the journal is deleted once done (spec 006 research.md §2). A journal
 * found later means the change was cut off; applying it again finishes the
 * job, since every step can be repeated safely.
 */
import type {
  BulkImportInput,
  LoggingDraft,
} from '../../application/ports/storage-port';
import type { Exercise } from '../../domain/exercise';
import { withoutReplaced } from '../../application/logging/exercise-references';
import type { ExerciseId } from '../../domain/ids';
import type { Session } from '../../domain/session';
import type { DataFiles } from './data-files';
import {
  DRAFT_FILE,
  EXERCISES_FILE,
  META_FILE,
  sessionPath,
  SETTINGS_FILE,
} from './layout';

export type PendingChange =
  | { kind: 'import'; input: BulkImportInput }
  | { kind: 'reset'; seedExercises: Exercise[]; schemaVersion: number }
  | { kind: 'delete-before'; cutoff: string }
  | {
      /** An exercise merged away or deleted: the new catalogue, and the
       * sessions and draft that named it. */
      kind: 'catalogue-change';
      removedId: ExerciseId;
      exercises: Exercise[];
      sessions: Session[];
      draft?: LoggingDraft;
    };

/** The version the data has afterwards, for the changes that set it. */
export function schemaVersionAfter(change: PendingChange): number | undefined {
  if ('input' in change) return change.input.schemaVersion;
  if ('schemaVersion' in change) return change.schemaVersion;
  return undefined;
}

export async function applyChange(
  files: DataFiles,
  change: PendingChange,
): Promise<void> {
  switch (change.kind) {
    case 'import':
      return applyImport(files, change.input);
    case 'reset':
      return applyReset(files, change);
    case 'delete-before':
      for (const path of await sessionsBefore(files, change.cutoff)) {
        await files.remove(path);
      }
      return;
    case 'catalogue-change':
      // The catalogue goes last: until then every exercise named still exists,
      // even if an older version of the app drops the journal halfway.
      for (const session of change.sessions) {
        await files.put(sessionPath(session.id), session);
      }
      if (change.draft) await files.put(DRAFT_FILE, change.draft);
      await files.put(EXERCISES_FILE, change.exercises);
  }
}

/** Paths of the sessions dated strictly before `cutoff` (spec 010 FR-009).
 * An unreadable file has no known date, so it stays. */
export async function sessionsBefore(
  files: DataFiles,
  cutoff: string,
): Promise<string[]> {
  const cutoffInstant = Date.parse(cutoff);
  return [...(await files.sessions())]
    .filter(([, session]) => Date.parse(session.dateTime) < cutoffInstant)
    .map(([path]) => path);
}

async function applyImport(
  files: DataFiles,
  input: BulkImportInput,
): Promise<void> {
  let catalogue: Exercise[] = [];
  if (input.exercises.length > 0) {
    const existing = (await files.get<Exercise[]>(EXERCISES_FILE)) ?? [];
    const byId = new Map(existing.map((e) => [e.id, e]));
    for (const exercise of input.exercises) byId.set(exercise.id, exercise);
    catalogue = [...byId.values()];
    await files.put(EXERCISES_FILE, catalogue);
  }
  for (const session of input.sessions) {
    await files.put(sessionPath(session.id), session);
  }
  if (input.settings !== undefined) {
    await files.put(SETTINGS_FILE, input.settings);
  }
  if (input.loggingDraft !== undefined) {
    await files.put(DRAFT_FILE, input.loggingDraft);
  }
  // Only now does nothing name the replaced ones: until then every exercise
  // named still exists, even if an older version of the app drops the journal.
  const staying = withoutReplaced(catalogue, input);
  if (staying.length < catalogue.length) {
    await files.put(EXERCISES_FILE, staying);
  }
  await files.put(META_FILE, { schemaVersion: input.schemaVersion });
}

/** "Delete everything" includes damaged files and the copies kept of them. */
async function applyReset(
  files: DataFiles,
  change: { seedExercises: Exercise[]; schemaVersion: number },
): Promise<void> {
  for (const path of await files.listDisposable()) await files.erase(path);
  for (const path of [DRAFT_FILE, SETTINGS_FILE, EXERCISES_FILE, META_FILE]) {
    await files.erase(path);
  }
  await files.put(EXERCISES_FILE, change.seedExercises);
  await files.put(META_FILE, { schemaVersion: change.schemaVersion });
}
