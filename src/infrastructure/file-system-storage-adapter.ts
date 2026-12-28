import type {
  StoragePort,
  DateRange,
  DraftVersion,
  LoggingDraft,
  BulkImportInput,
} from '../application/ports/storage-port';
import type { Settings } from '../application/ports/settings';
import type { StorageStatus } from '../application/ports/storage-status';
import type { Session } from '../domain/session';
import type { Exercise } from '../domain/exercise';
import type { SessionId, ExerciseId } from '../domain/ids';
import { SIMILAR_ID_MESSAGE, StorageError } from '../application/errors';
import { settleImportedCategories } from '../application/catalogue/categories';
import {
  absorbExercise,
  pruneExercise,
  referencesExercise,
  repointExercise,
  withoutReplaced,
  withRepointedContent,
} from '../application/logging/exercise-references';
import {
  migrateExerciseTemplateDefaults as withTemplateDefaults,
  migrateExerciseDefaultLoadType,
  migrateSessionBandLoads,
  migrateDraftBandLoad,
} from '../application/schema-migration';
import { sessionsBefore } from './file-system/bulk-write';
import { DataFolder } from './file-system/data-folder';
import type { FileSystemHandleProvider } from './file-system/data-folder';
import type { DataFiles } from './file-system/data-files';
import { ifReadable } from './file-system/json-files';
import {
  EXERCISES_FILE,
  DRAFT_FILE,
  SETTINGS_FILE,
  META_FILE,
  sessionPath,
} from './file-system/layout';
import { readSchemaVersion } from './file-system/migrations';
import { GymLogDatabase } from './indexed-db/schema';
import { CURRENT_SCHEMA_VERSION } from './schema-version';

export type { FileSystemHandleProvider };

/** The catalogue a change starts from. Rejects on a damaged one: building on
 * an empty list instead would drop everything it holds. */
async function readCatalogue(files: DataFiles): Promise<Exercise[]> {
  return (await files.get<Exercise[]>(EXERCISES_FILE)) ?? [];
}

/** Files from an older version keep what it wrote until they are changed. */
const asRead = (exercise: Exercise): Exercise =>
  migrateExerciseDefaultLoadType(withTemplateDefaults(exercise));

/**
 * Durable `StoragePort` implementation backed by the File System Access
 * API (ADR-0002; spec 003 FR-002). Selected by the composition root
 * wherever the API is available (spec 003 FR-004).
 *
 * This class says what each operation reads and writes. How lives in
 * `file-system/`: `data-folder.ts` holds the folder itself, with its lock,
 * its permission, its status and the writes made before there is one;
 * `data-files.ts` reads and writes its files, keeping the damaged ones;
 * `bulk-write.ts` and `migrations.ts` change many of them at once.
 *
 * Reads never migrate the files, since that would need a write gesture. Data
 * still in an old shape is converted in memory instead.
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

  async saveSession(
    session: Session,
    replacing?: Session | null,
  ): Promise<void> {
    await this.#folder.writeSession(session, replacing);
  }

  async getSession(id: SessionId): Promise<Session | undefined> {
    const session = await this.#folder.read((files) =>
      files.get<Session>(sessionPath(id)),
    );
    return session && migrateSessionBandLoads(session);
  }

  async listSessions(range: DateRange): Promise<Session[]> {
    const from = Date.parse(range.from);
    const to = Date.parse(range.to);
    const sessions = await this.#folder.read((files) => files.sessions());
    return [...sessions.values()]
      .filter((session) => {
        const dateTime = Date.parse(session.dateTime);
        return dateTime >= from && dateTime <= to;
      })
      .map(migrateSessionBandLoads);
  }

  async deleteSession(id: SessionId): Promise<void> {
    await this.#folder.write((files) => files.remove(sessionPath(id)));
  }

  // Exercise catalogue

  async saveExercise(exercise: Exercise): Promise<void> {
    await this.changeExercises(() => [exercise]);
  }

  async changeExercises(
    change: (catalogue: Exercise[]) => Exercise[],
  ): Promise<Exercise[]> {
    return this.#folder.write(async (files) => {
      const catalogue = await readCatalogue(files);
      // A copy: what is waiting for a folder isn't read from a file.
      const changed = change(structuredClone(catalogue).map(asRead));
      if (changed.length > 0) {
        const ids = new Set(changed.map(({ id }) => id));
        const others = catalogue.filter(({ id }) => !ids.has(id));
        await files.put(EXERCISES_FILE, [...others, ...changed]);
      }
      return changed;
    });
  }

  async seedCatalogue(samples: Exercise[]): Promise<void> {
    await this.#folder.offerSamples(samples);
  }

  async getExercise(id: ExerciseId): Promise<Exercise | undefined> {
    return (await this.listExercises()).find((e) => e.id === id);
  }

  async listExercises(): Promise<Exercise[]> {
    const exercises = await this.#folder.read((files) =>
      ifReadable(readCatalogue(files)),
    );
    return (exercises ?? []).map(asRead);
  }

  async mergeExercises(
    survivorId: ExerciseId,
    loserId: ExerciseId,
  ): Promise<void> {
    if (survivorId === loserId) {
      throw new StorageError(
        'mergeExercises: survivorId and loserId must be distinct.',
      );
    }
    await this.#removeExercise(
      loserId,
      (exercises) => {
        const survivor = exercises.find((e) => e.id === survivorId);
        const loser = exercises.find((e) => e.id === loserId);
        if (!survivor || !loser) {
          throw new StorageError(
            'mergeExercises: both survivorId and loserId must resolve to an existing Exercise.',
          );
        }
        const absorbed = absorbExercise(survivor, loser);
        return exercises
          .filter((e) => e !== loser)
          .map((e) => (e === survivor ? absorbed : e));
      },
      (content) => repointExercise(content, loserId, survivorId),
    );
  }

  async deleteExerciseCascade(id: ExerciseId): Promise<void> {
    await this.#removeExercise(
      id,
      (exercises) => {
        const remaining = exercises.filter((e) => e.id !== id);
        if (remaining.length === exercises.length) {
          throw new StorageError(
            'deleteExerciseCascade: id must resolve to an existing Exercise.',
          );
        }
        return remaining;
      },
      (content) => pruneExercise(content, id),
    );
  }

  /** Changes the catalogue and rewrites whatever named `removedId`. */
  async #removeExercise(
    removedId: ExerciseId,
    changeCatalogue: (exercises: Exercise[]) => Exercise[],
    rewrite: <T extends Session | LoggingDraft>(content: T) => T,
  ): Promise<void> {
    await this.#folder.applyAtomically(async (files) => {
      const exercises = changeCatalogue(await readCatalogue(files));
      const sessions = [...(await files.sessions()).values()]
        .filter((session) => referencesExercise(session, removedId))
        .map(rewrite);
      const draft = await ifReadable(files.get<LoggingDraft>(DRAFT_FILE));
      return {
        kind: 'catalogue-change',
        removedId,
        exercises,
        sessions,
        ...(draft &&
          referencesExercise(draft, removedId) && { draft: rewrite(draft) }),
      };
    });
  }

  // The logging draft

  async saveDraft(
    draft: LoggingDraft,
    replacing?: DraftVersion | null,
  ): Promise<void> {
    await this.#folder.writeDraft(draft, replacing);
  }

  async getDraft(): Promise<LoggingDraft | undefined> {
    const draft = await this.#readSeen<LoggingDraft>(DRAFT_FILE);
    return draft && migrateDraftBandLoad(draft);
  }

  async discardDraft(replacing?: DraftVersion | null): Promise<void> {
    await this.#folder.writeDraft(undefined, replacing);
  }

  async logDraft(
    session: Session,
    replacing?: DraftVersion | null,
  ): Promise<void> {
    await this.#folder.logDraft(session, replacing);
  }

  // Schema version

  async getSchemaVersion(): Promise<number> {
    return this.#folder.read(readSchemaVersion);
  }

  async setSchemaVersion(version: number): Promise<void> {
    await this.#folder.write((files) =>
      files.put(META_FILE, { schemaVersion: version }),
    );
  }

  // Settings (spec 006 FR-001/002)

  async getSettings(): Promise<Settings | undefined> {
    return this.#readSeen<Settings>(SETTINGS_FILE);
  }

  #readSeen<T>(path: string): Promise<T | undefined> {
    return this.#folder.read(async (files) => {
      const value = await ifReadable(files.get<T>(path));
      this.#folder.markSeen(path);
      return value;
    });
  }

  async saveSettings(settings: Settings): Promise<void> {
    await this.#folder.writeSettings(settings);
  }

  // Storage status (spec 009 FR-006-009/FR-017, spec 014 FR-002)

  async getStorageStatus(): Promise<StorageStatus> {
    return this.#folder.status();
  }

  async reconfirmFileSystemAccess(): Promise<void> {
    await this.#folder.reconnect();
  }

  onStorageStatusChange(listener: () => void): () => void {
    return this.#folder.onStatusChange(listener);
  }

  // Changes to everything at once (spec 006 FR-011/FR-015-016, spec 010).
  // Always asked for with a tap, so there is a gesture to get a folder with.

  async importBulk(input: BulkImportInput): Promise<void> {
    await this.#folder.applyAtomically(
      async (files) => {
        // Refused before the journal exists, not halfway through it.
        const exercises =
          input.exercises.length > 0
            ? settleImportedCategories(
                input.exercises,
                withoutReplaced(await readCatalogue(files), input),
              )
            : [];
        await refuseSimilarNames(files, input.sessions);
        const whole = input.replacedExercises?.length
          ? withRepointedContent(input, {
              sessions: [...(await files.sessions()).values()],
              draft: await ifReadable(files.get<LoggingDraft>(DRAFT_FILE)),
            })
          : input;
        return { kind: 'import', input: { ...whole, exercises } };
      },
      { needsFolder: 'Import', bringsCatalogue: input.exercises.length > 0 },
    );
  }

  async resetToFreshInstall(seedExercises: Exercise[]): Promise<void> {
    await this.#folder.applyAtomically(
      () =>
        Promise.resolve({
          kind: 'reset',
          seedExercises,
          schemaVersion: CURRENT_SCHEMA_VERSION,
        }),
      { needsFolder: 'Delete everything', startsOver: true },
    );
  }

  async deleteSessionsBefore(cutoff: string): Promise<number> {
    let removed = 0;
    await this.#folder.applyAtomically(
      async (files) => {
        removed = (await sessionsBefore(files, cutoff)).length;
        return { kind: 'delete-before', cutoff };
      },
      { needsFolder: 'Delete old data' },
    );
    return removed;
  }
}

/** Some folders take "A" and "a" for the same file, so one would replace the
 * other. The preview checks it too, but the folder may have changed since. */
async function refuseSimilarNames(
  files: DataFiles,
  sessions: Session[],
): Promise<void> {
  const stored = await files.listDisposable();
  const exact = new Set(stored);
  const similar = new Set(stored.map((path) => path.toLowerCase()));
  for (const { id } of sessions) {
    const path = sessionPath(id);
    if (!exact.has(path) && similar.has(path.toLowerCase())) {
      throw new StorageError(SIMILAR_ID_MESSAGE);
    }
  }
}
