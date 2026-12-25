/**
 * Brings the files of an open folder up to the current schema version
 * (`docs/requirements.md` §6). The rules themselves are shared with import
 * and IndexedDB (`application/schema-migration.ts`); this only applies them
 * to files.
 */
import type { LoggingDraft } from '../../application/ports/storage-port';
import type { Exercise } from '../../domain/exercise';
import type { Session } from '../../domain/session';
import { StorageError } from '../../application/errors';
import {
  migrateDraftBandLoad,
  migrateExerciseCatalogue,
  migrateExerciseCatalogueLoadType,
  migrateSessionBandLoads,
} from '../../application/schema-migration';
import { CURRENT_SCHEMA_VERSION, decideSchemaAction } from '../schema-version';
import { DRAFT_FILE, EXERCISES_FILE, SESSIONS_DIR } from './layout';
import {
  openDirectoryIfPresent,
  readAllJsonFiles,
  readJsonFile,
  writeJsonFile,
} from './json-files';

/** What to do with data stored at `stored`; refuses newer versions, with
 * nothing written. */
export function schemaActionOrRefuse(stored: number): 'migrate' | 'open' {
  const action = decideSchemaAction(stored, CURRENT_SCHEMA_VERSION);
  if (action === 'refuse') {
    throw new StorageError(
      `Stored schema version ${String(stored)} is newer than this app understands (current: ${String(CURRENT_SCHEMA_VERSION)}). Update the app before continuing — nothing has been written.`,
      undefined,
      'schema-too-new',
    );
  }
  return action;
}

async function rewriteExercises(
  root: FileSystemDirectoryHandle,
  migrate: (exercises: Exercise[]) => Exercise[],
): Promise<void> {
  const exercises = await readJsonFile<Exercise[]>(root, EXERCISES_FILE);
  if (!exercises || exercises.length === 0) return;
  await writeJsonFile(root, EXERCISES_FILE, migrate(exercises));
}

async function rewriteSessionBandLoads(
  root: FileSystemDirectoryHandle,
): Promise<void> {
  const dir = await openDirectoryIfPresent(root, SESSIONS_DIR);
  if (!dir) return;
  for (const { name, value } of await readAllJsonFiles<Session>(dir)) {
    const migrated = migrateSessionBandLoads(value);
    if (JSON.stringify(migrated) === JSON.stringify(value)) continue;
    await writeJsonFile(dir, name, migrated);
  }
}

/**
 * Rewrites the files of a folder stored at version `stored`. Each step is
 * gated on that version, not only on "a migration is due", so a later one
 * never repeats an earlier backfill.
 *
 * v2 -> v3 (ADR-0008), v3 -> v4 (ADR-0013) and v5 -> v6 (ADR-0018) have
 * nothing to rewrite: see `IndexedDbStorageAdapter`'s own schema check.
 */
export async function migrateFolder(
  root: FileSystemDirectoryHandle,
  stored: number,
): Promise<void> {
  if (stored < 2) {
    // v1 -> v2 (ADR-0006): the set-entry template's safe defaults.
    await rewriteExercises(root, (e) => migrateExerciseCatalogue(e, 1));
  }
  if (stored < 5) {
    // v4 -> v5 (ADR-0016): `band` loads become free text, in sessions, in the
    // catalogue's default load and in the draft.
    await rewriteSessionBandLoads(root);
    await rewriteExercises(root, (e) => migrateExerciseCatalogueLoadType(e, 4));
    const draft = await readJsonFile<LoggingDraft>(root, DRAFT_FILE);
    if (draft) {
      await writeJsonFile(root, DRAFT_FILE, migrateDraftBandLoad(draft));
    }
  }
}
