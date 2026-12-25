/**
 * Writes that touch many files and must land completely or not at all (spec
 * 006 FR-011/FR-015, spec 010 FR-010). The File System Access API has no
 * transaction, so each one first writes a journal saying what it is about to
 * do and deletes it once done (spec 006 research.md §2). A journal found
 * later means the write was cut off; applying it again finishes the job,
 * since every step can be repeated safely.
 */
import type { BulkImportInput } from '../../application/ports/storage-port';
import type { Exercise } from '../../domain/exercise';
import type { Session } from '../../domain/session';
import {
  DRAFT_FILE,
  EXERCISES_FILE,
  META_FILE,
  PENDING_BULK_WRITE_FILE,
  SESSIONS_DIR,
  SETTINGS_FILE,
  sessionFileName,
} from './layout';
import {
  readAllJsonFiles,
  readJsonFile,
  removeFileIfPresent,
  runWrite,
  writeJsonFile,
} from './json-files';

export type PendingBulkWrite =
  | { kind: 'import'; input: BulkImportInput }
  | { kind: 'reset'; seedExercises: Exercise[]; schemaVersion: number }
  | { kind: 'delete-before'; cutoff: string };

/** Resolves to the number of sessions a `delete-before` removed, else 0. */
export async function runBulkWrite(
  root: FileSystemDirectoryHandle,
  write: PendingBulkWrite,
): Promise<number> {
  await writeJsonFile(root, PENDING_BULK_WRITE_FILE, write);
  const removed = await apply(root, write);
  await removeFileIfPresent(root, PENDING_BULK_WRITE_FILE);
  return removed;
}

/** Finishes a write that was cut off, if there is one, and returns it. */
export async function replayPendingBulkWrite(
  root: FileSystemDirectoryHandle,
): Promise<PendingBulkWrite | undefined> {
  const pending = await readJsonFile<PendingBulkWrite>(
    root,
    PENDING_BULK_WRITE_FILE,
  );
  if (!pending) return undefined;
  await apply(root, pending);
  await removeFileIfPresent(root, PENDING_BULK_WRITE_FILE);
  return pending;
}

async function apply(
  root: FileSystemDirectoryHandle,
  write: PendingBulkWrite,
): Promise<number> {
  switch (write.kind) {
    case 'import':
      await applyImport(root, write.input);
      return 0;
    case 'reset':
      await applyReset(root, write);
      return 0;
    case 'delete-before':
      return applyDeleteBefore(root, write.cutoff);
  }
}

function openSessionsDir(
  root: FileSystemDirectoryHandle,
): Promise<FileSystemDirectoryHandle> {
  return runWrite(() =>
    root.getDirectoryHandle(SESSIONS_DIR, { create: true }),
  );
}

async function applyImport(
  root: FileSystemDirectoryHandle,
  input: BulkImportInput,
): Promise<void> {
  if (input.exercises.length > 0) {
    const existing =
      (await readJsonFile<Exercise[]>(root, EXERCISES_FILE)) ?? [];
    const byId = new Map(existing.map((e) => [e.id, e]));
    for (const exercise of input.exercises) byId.set(exercise.id, exercise);
    await writeJsonFile(root, EXERCISES_FILE, [...byId.values()]);
  }
  if (input.sessions.length > 0) {
    const dir = await openSessionsDir(root);
    for (const session of input.sessions) {
      await writeJsonFile(dir, sessionFileName(session.id), session);
    }
  }
  if (input.settings !== undefined) {
    await writeJsonFile(root, SETTINGS_FILE, input.settings);
  }
  if (input.loggingDraft !== undefined) {
    await writeJsonFile(root, DRAFT_FILE, input.loggingDraft);
  }
  await writeJsonFile(root, META_FILE, { schemaVersion: input.schemaVersion });
}

async function applyReset(
  root: FileSystemDirectoryHandle,
  payload: { seedExercises: Exercise[]; schemaVersion: number },
): Promise<void> {
  const sessionsDir = await openSessionsDir(root);
  const names: string[] = [];
  for await (const [name, handle] of sessionsDir.entries()) {
    if (handle.kind === 'file') names.push(name);
  }
  for (const name of names) {
    await runWrite(() => sessionsDir.removeEntry(name));
  }
  await writeJsonFile(root, EXERCISES_FILE, payload.seedExercises);
  await removeFileIfPresent(root, DRAFT_FILE);
  await removeFileIfPresent(root, SETTINGS_FILE);
  await writeJsonFile(root, META_FILE, {
    schemaVersion: payload.schemaVersion,
  });
}

/** Removes every session dated strictly before `cutoff` (spec 010 FR-009). */
async function applyDeleteBefore(
  root: FileSystemDirectoryHandle,
  cutoff: string,
): Promise<number> {
  const cutoffInstant = Date.parse(cutoff);
  const sessionsDir = await openSessionsDir(root);
  const matches = (await readAllJsonFiles<Session>(sessionsDir)).filter(
    ({ value }) => Date.parse(value.dateTime) < cutoffInstant,
  );
  for (const { name } of matches) {
    await runWrite(() => sessionsDir.removeEntry(name));
  }
  return matches.length;
}
