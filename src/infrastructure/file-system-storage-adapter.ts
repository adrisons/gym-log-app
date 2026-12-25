import type {
  StoragePort,
  DateRange,
  LoggingDraft,
  BulkImportInput,
} from '../application/ports/storage-port';
import type { Settings } from '../application/ports/settings';
import type { StorageStatus } from '../application/ports/storage-status';
import type { Session } from '../domain/session';
import type { Exercise } from '../domain/exercise';
import type { SessionId, ExerciseId } from '../domain/ids';
import { StorageError } from '../application/errors';
import {
  absorbExercise,
  pruneExercise,
  referencesExercise,
  repointExercise,
} from '../application/logging/exercise-references';
import {
  migrateExerciseTemplateDefaults as withTemplateDefaults,
  migrateExerciseDefaultLoadType,
  migrateSessionBandLoads,
  migrateDraftBandLoad,
} from '../application/schema-migration';
import {
  EXERCISES_FILE,
  DRAFT_FILE,
  SETTINGS_FILE,
  META_FILE,
} from './file-system/layout';
import { DataFolder } from './file-system/data-folder';
import type { FileSystemHandleProvider } from './file-system/data-folder';
import { runBulkWrite } from './file-system/bulk-write';
import { GymLogDatabase } from './indexed-db/schema';
import { CURRENT_SCHEMA_VERSION } from './schema-version';

export type { FileSystemHandleProvider };

const ALL_SESSIONS: DateRange = { from: '0000-01-01', to: '9999-12-31' };

/**
 * Durable `StoragePort` implementation backed by the File System Access
 * API (ADR-0002; spec 003 FR-002). Selected by the composition root
 * wherever the API is available (spec 003 FR-004).
 *
 * This class says what each operation reads and writes. How lives in
 * `file-system/`: `data-folder.ts` holds the folder itself, with its
 * permission, its schema version and the writes made before there is one;
 * `migrations.ts`, `bulk-write.ts` and `json-files.ts` work on open folders.
 */
export class FileSystemStorageAdapter implements StoragePort {
  readonly #folder: DataFolder;

  /** `knownHandle` is for tests only: see `DataFolder`'s constructor. */
  constructor(
    getHandle: FileSystemHandleProvider,
    db: GymLogDatabase = new GymLogDatabase(),
    knownHandle?: FileSystemDirectoryHandle,
  ) {
    this.#folder = new DataFolder(getHandle, db, knownHandle);
  }

  // Sessions

  async saveSession(session: Session): Promise<void> {
    await this.#folder.ensureSchemaCheckedForWrite();
    await this.#folder.writeSession(session);
  }

  async getSession(id: SessionId): Promise<Session | undefined> {
    await this.#folder.finishPendingBulkWrite();
    const session = await this.#folder.readSession(id);
    // Never gated behind `ensureSchemaCheckedForWrite` (reads must not
    // require a write gesture — see `DataFolder`) — a
    // still-on-disk pre-v5 `kind: 'band'` load is normalized in memory
    // here instead, the same migration the on-disk backfill eventually
    // applies for real.
    return session && migrateSessionBandLoads(session);
  }

  async listSessions(range: DateRange): Promise<Session[]> {
    await this.#folder.finishPendingBulkWrite();
    const from = Date.parse(range.from);
    const to = Date.parse(range.to);
    const inRange = (s: Session): boolean => {
      const dateTime = Date.parse(s.dateTime);
      return dateTime >= from && dateTime <= to;
    };

    const sessions = (await this.#folder.readAllSessions()).filter(inRange);
    // See `getSession`'s own comment — same in-memory band-load
    // normalization for every session this read path returns.
    return sessions.map(migrateSessionBandLoads);
  }

  async deleteSession(id: SessionId): Promise<void> {
    await this.#folder.ensureSchemaCheckedForWrite();
    await this.#folder.deleteSession(id);
  }

  // Exercise catalogue

  async saveExercise(exercise: Exercise): Promise<void> {
    await this.#folder.ensureSchemaCheckedForWrite();
    const exercises =
      (await this.#folder.readJson<Exercise[]>(EXERCISES_FILE, true)) ?? [];
    const next = exercises.filter((e) => e.id !== exercise.id);
    next.push(exercise);
    await this.#folder.writeJson(EXERCISES_FILE, next);
  }

  async getExercise(id: ExerciseId): Promise<Exercise | undefined> {
    await this.#folder.finishPendingBulkWrite();
    const exercises =
      (await this.#folder.readJson<Exercise[]>(EXERCISES_FILE)) ?? [];
    const exercise = exercises.find((e) => e.id === id);
    // See `getSession`'s own comment on why a read path normalizes
    // in-memory rather than requiring a write gesture — same reasoning for
    // a still-on-disk pre-v5 `defaultLoadType: 'band'`.
    return (
      exercise && migrateExerciseDefaultLoadType(withTemplateDefaults(exercise))
    );
  }

  async listExercises(): Promise<Exercise[]> {
    await this.#folder.finishPendingBulkWrite();
    const exercises =
      (await this.#folder.readJson<Exercise[]>(EXERCISES_FILE)) ?? [];
    return exercises
      .map(withTemplateDefaults)
      .map(migrateExerciseDefaultLoadType);
  }

  async mergeExercises(
    survivorId: ExerciseId,
    loserId: ExerciseId,
  ): Promise<void> {
    await this.#folder.ensureSchemaCheckedForWrite();
    if (survivorId === loserId) {
      throw new StorageError(
        'mergeExercises: survivorId and loserId must be distinct.',
      );
    }
    const exercises =
      (await this.#folder.readJson<Exercise[]>(EXERCISES_FILE, true)) ?? [];
    const survivor = exercises.find((e) => e.id === survivorId);
    const loser = exercises.find((e) => e.id === loserId);
    if (!survivor || !loser) {
      throw new StorageError(
        'mergeExercises: both survivorId and loserId must resolve to an existing Exercise.',
      );
    }

    const nextExercises = exercises
      .filter((e) => e.id !== loserId)
      .map((e) => (e.id === survivorId ? absorbExercise(survivor, loser) : e));
    this.#folder.markExerciseRemoved(loserId);
    await this.#folder.writeJson(EXERCISES_FILE, nextExercises);

    for (const session of await this.listSessions(ALL_SESSIONS)) {
      if (!referencesExercise(session, loserId)) continue;
      await this.saveSession(repointExercise(session, loserId, survivorId));
    }

    const draft = await this.#folder.readJson<LoggingDraft>(DRAFT_FILE, true);
    if (draft && referencesExercise(draft, loserId)) {
      await this.#folder.writeJson(
        DRAFT_FILE,
        repointExercise(draft, loserId, survivorId),
      );
    }
  }

  async deleteExerciseCascade(id: ExerciseId): Promise<void> {
    await this.#folder.ensureSchemaCheckedForWrite();
    const exercises =
      (await this.#folder.readJson<Exercise[]>(EXERCISES_FILE, true)) ?? [];
    if (!exercises.some((e) => e.id === id)) {
      throw new StorageError(
        'deleteExerciseCascade: id must resolve to an existing Exercise.',
      );
    }
    this.#folder.markExerciseRemoved(id);
    await this.#folder.writeJson(
      EXERCISES_FILE,
      exercises.filter((e) => e.id !== id),
    );

    for (const session of await this.listSessions(ALL_SESSIONS)) {
      if (!referencesExercise(session, id)) continue;
      await this.saveSession(pruneExercise(session, id));
    }

    const draft = await this.#folder.readJson<LoggingDraft>(DRAFT_FILE, true);
    if (draft && referencesExercise(draft, id)) {
      await this.#folder.writeJson(DRAFT_FILE, pruneExercise(draft, id));
    }
  }

  // The logging draft

  async saveDraft(draft: LoggingDraft): Promise<void> {
    await this.#folder.ensureSchemaCheckedForWrite();
    await this.#folder.writeJson(DRAFT_FILE, draft);
  }

  async getDraft(): Promise<LoggingDraft | undefined> {
    await this.#folder.finishPendingBulkWrite();
    const draft = await this.#folder.readJson<LoggingDraft>(DRAFT_FILE);
    // See `getSession`'s own comment — same in-memory band-load
    // normalization for a still-on-disk pre-v5 draft.
    return draft && migrateDraftBandLoad(draft);
  }

  async discardDraft(): Promise<void> {
    await this.#folder.ensureSchemaCheckedForWrite();
    await this.#folder.deleteFile(DRAFT_FILE);
  }

  // Schema version

  async getSchemaVersion(): Promise<number> {
    await this.#folder.finishPendingBulkWrite();
    return this.#folder.readSchemaVersion(false);
  }

  async setSchemaVersion(version: number): Promise<void> {
    await this.#folder.writeJson(META_FILE, { schemaVersion: version });
  }

  // Settings (spec 006 FR-001/002)

  async getSettings(): Promise<Settings | undefined> {
    await this.#folder.finishPendingBulkWrite();
    return this.#folder.readJson<Settings>(SETTINGS_FILE);
  }

  async saveSettings(settings: Settings): Promise<void> {
    await this.#folder.ensureSchemaCheckedForWrite();
    await this.#folder.writeJson(SETTINGS_FILE, settings);
  }

  // Storage status (spec 009 FR-006-009/FR-017)

  async getStorageStatus(): Promise<StorageStatus> {
    const handle = await this.#folder.resolveHandleForStatus();
    if (!handle) {
      // Nothing chosen yet (folder is asked lazily, on first save) — not
      // an error state (spec 009 User Story 2, Acceptance Scenario 4).
      return {
        kind: 'file-system',
        folderName: undefined,
        permission: 'granted',
      };
    }
    const permission = await handle.queryPermission({ mode: 'readwrite' });
    return {
      kind: 'file-system',
      folderName: handle.name,
      permission: permission === 'granted' ? 'granted' : 'needs-reconfirmation',
    };
  }

  async reconfirmFileSystemAccess(): Promise<void> {
    const handle = await this.#folder.resolveHandleForStatus();
    if (!handle) {
      throw new StorageError(
        'No folder has been chosen yet — nothing to reconfirm access to.',
      );
    }
    const permission = await handle.requestPermission({ mode: 'readwrite' });
    if (permission !== 'granted') {
      throw new StorageError(
        'File System Access permission was lost or revoked for this directory.',
        undefined,
        'permission-lost',
      );
    }
    this.#folder.adopt(handle);
  }

  // Bulk atomic write (spec 006 FR-011/FR-015-016) — write-ahead journal,
  // research.md §2. Both methods force a real directory handle up front:
  // unlike the schema-check/mount-time writes the overlay mechanism exists
  // for, these two are always explicitly user-gesture-initiated (a tap on
  // "Import"/"Delete everything" in Settings), so there is always a live
  // gesture to acquire one with.

  async importBulk(input: BulkImportInput): Promise<void> {
    await this.#folder.ensureSchemaCheckedForWrite();
    const root = await this.#folder.resolveHandle(true);
    if (!root) {
      throw new StorageError(
        'Import needs File System Access permission — try again from a direct tap on Import.',
      );
    }
    await runBulkWrite(root, { kind: 'import', input });
  }

  async resetToFreshInstall(seedExercises: Exercise[]): Promise<void> {
    await this.#folder.ensureSchemaCheckedForWrite();
    const root = await this.#folder.resolveHandle(true);
    if (!root) {
      throw new StorageError(
        'Delete everything needs File System Access permission — try again from a direct tap on Delete everything.',
      );
    }
    await runBulkWrite(root, {
      kind: 'reset',
      seedExercises,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    });
    this.#folder.dropQueuedSessions();
  }

  async deleteSessionsBefore(cutoff: string): Promise<number> {
    await this.#folder.ensureSchemaCheckedForWrite();
    const root = await this.#folder.resolveHandle(true);
    if (!root) {
      throw new StorageError(
        'Delete old data needs File System Access permission — try again from a direct tap on Delete old data.',
      );
    }
    return runBulkWrite(root, { kind: 'delete-before', cutoff });
  }
}
