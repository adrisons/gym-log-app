/**
 * Brings the files of an open folder up to the current schema version
 * (`docs/requirements.md` §6). The rules themselves are shared with import
 * and IndexedDB (`application/schema-migration.ts`); this only applies them
 * to files.
 */
import type { LoggingDraft } from '../../application/ports/storage-port';
import type { Exercise } from '../../domain/exercise';
import { StorageError } from '../../application/errors';
import {
  migrateDraftBandLoad,
  migrateExerciseCatalogue,
  migrateExerciseCatalogueLoadType,
  migrateSessionBandLoads,
} from '../../application/schema-migration';
import { CURRENT_SCHEMA_VERSION, decideSchemaAction } from '../schema-version';
import type { DataFiles } from './data-files';
import { ifReadable, isUnreadable } from './json-files';
import { DRAFT_FILE, EXERCISES_FILE, META_FILE } from './layout';

/** 0 if the folder was never used. A damaged version file counts as the
 * oldest version: migrating again changes nothing, and refusing would block
 * every save. */
export async function readSchemaVersion(files: DataFiles): Promise<number> {
  try {
    const meta = await files.get<{ schemaVersion: number }>(META_FILE);
    return meta?.schemaVersion ?? 0;
  } catch (error) {
    if (isUnreadable(error)) return 1;
    throw error;
  }
}

export async function refuseNewerSchema(files: DataFiles): Promise<void> {
  refuseNewerVersion(await readSchemaVersion(files));
}

export function refuseNewerVersion(stored: number): void {
  if (decideSchemaAction(stored, CURRENT_SCHEMA_VERSION) !== 'refuse') return;
  throw new StorageError(
    `Stored schema version ${String(stored)} is newer than this app understands (current: ${String(CURRENT_SCHEMA_VERSION)}). Update the app before continuing — nothing has been written.`,
    undefined,
    'schema-too-new',
  );
}

/** Migrates if due. Damaged files stay as they are. */
export async function migrateFiles(files: DataFiles): Promise<void> {
  const stored = await readSchemaVersion(files);
  if (stored === CURRENT_SCHEMA_VERSION) return;
  // v2 -> v3 (ADR-0008), v3 -> v4 (ADR-0013), v5 -> v6 (ADR-0018),
  // v6 -> v7 (ADR-0038), v7 -> v8 (ADR-0039) and v8 -> v9 (ADR-0052) have
  // nothing to rewrite: see
  // `IndexedDbStorageAdapter`'s own schema check.
  if (stored > 0 && stored < 5) await rewriteForV5(files, stored);
  // A folder never used before adopts the current version too (FR-007a).
  await files.put(META_FILE, { schemaVersion: CURRENT_SCHEMA_VERSION });
}

/** v1 -> v2 (ADR-0006) gives exercises the set-entry template's defaults.
 * v4 -> v5 (ADR-0016) turns `band` loads into free text, in the catalogue,
 * the sessions and the draft. */
async function rewriteForV5(files: DataFiles, stored: number): Promise<void> {
  const exercises = await ifReadable(files.get<Exercise[]>(EXERCISES_FILE));
  if (exercises) {
    await files.put(
      EXERCISES_FILE,
      migrateExerciseCatalogueLoadType(
        migrateExerciseCatalogue(exercises, stored),
        stored,
      ),
    );
  }
  for (const [path, session] of await files.sessions()) {
    const migrated = migrateSessionBandLoads(session);
    if (JSON.stringify(migrated) !== JSON.stringify(session)) {
      await files.put(path, migrated);
    }
  }
  const draft = await ifReadable(files.get<LoggingDraft>(DRAFT_FILE));
  if (draft) await files.put(DRAFT_FILE, migrateDraftBandLoad(draft));
}
