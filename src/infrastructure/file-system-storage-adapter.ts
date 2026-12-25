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
  migrateExerciseCatalogue,
  migrateExerciseTemplateDefaults as withTemplateDefaults,
  migrateExerciseCatalogueLoadType,
  migrateExerciseDefaultLoadType,
  migrateSessionBandLoads,
  migrateDraftBandLoad,
} from '../application/schema-migration';
import {
  SESSIONS_DIR,
  EXERCISES_FILE,
  DRAFT_FILE,
  SETTINGS_FILE,
  META_FILE,
  PENDING_BULK_WRITE_FILE,
  sessionPath,
  setAsideFileName,
  unreadableCopyName,
} from './file-system/layout';
import {
  listJsonFiles,
  readJson,
  readText,
  removeFile,
  toStorageError,
  writeJson,
  writeText,
} from './file-system/json-file';
import { withFolderLock } from './file-system/folder-lock';
import {
  isStoredCatalogue,
  isStoredDraft,
  isStoredMeta,
  isStoredSession,
  isStoredSettings,
  type StoredMeta,
} from './file-system/stored-shapes';
import {
  GymLogDatabase,
  FILE_SYSTEM_HANDLE_ROW_KEY,
} from './indexed-db/schema';
import { CURRENT_SCHEMA_VERSION, decideSchemaAction } from './schema-version';
import {
  referencesExercise,
  repointExercise,
  pruneExercise,
} from './exercise-cascade';

/** Acquires the root directory handle. Only called by a write, or by
 * `reconfirmFileSystemAccess`, when no folder was chosen yet (spec 003
 * research.md §2). */
export type FileSystemHandleProvider = () => Promise<FileSystemDirectoryHandle>;

type Folder = FileSystemDirectoryHandle;

type OverlayEntry = { kind: 'value'; value: unknown } | { kind: 'deleted' };

/** Only the files that change: the whole catalogue, some sessions and, if
 * it named the exercise, the draft. */
interface CatalogueChange {
  exercises: Exercise[];
  sessions: Session[];
  draft?: LoggingDraft;
}

/**
 * The write-ahead journal every change touching several files writes before
 * its first target file, and deletes after the last one. The File System
 * Access API has no multi-file transaction, so this is how `StoragePort`'s
 * all-or-nothing contract holds: a journal still there means the change was
 * interrupted, and it is finished before anything else runs (spec 006
 * research.md §2). Applying one twice gives the same result.
 */
type PendingChange =
  | { kind: 'import'; input: BulkImportInput }
  | { kind: 'reset'; seedExercises: Exercise[]; schemaVersion: number }
  | { kind: 'delete-before'; cutoff: string }
  | ({ kind: 'catalogue-change' } & CatalogueChange);

/**
 * Durable `StoragePort` implementation backed by the File System Access
 * API (ADR-0002; spec 003 FR-002). Selected by the composition root
 * wherever the API is available (spec 003 FR-004).
 *
 * Every public method runs through `#read` or `#write`, which own the folder
 * lock, pending changes, error translation and status changes (ADR-0031).
 * Private methods assume they already hold the lock.
 *
 * Never calls `showDirectoryPicker()` itself — `getHandle` (constructor
 * param) is the composition root's own acquisition call (production) or a
 * test's OPFS `navigator.storage.getDirectory()` (research.md §2/§3).
 * Once acquired, the handle is cached in `db`'s `fileSystemHandle` table
 * so a later launch reuses it via a silent `queryPermission` check, never
 * a re-prompt.
 *
 * Read/write split (FR-004a): a *read* never calls `getHandle()` — on a
 * device with no handle yet there is by definition nothing to read, so
 * reads return their "empty" result with no dialog.
 *
 * The overlay: `showDirectoryPicker()` needs a live user gesture and the
 * user may cancel it. Rejecting the write would block logging, so without a
 * folder it is kept in `#overlay` (in memory) and the call resolves. The
 * status then says `unsavedChanges`, and the first write that gets a folder
 * flushes the overlay to it. A folder that lost its permission is a
 * different, real failure (`'permission-lost'`), never shadowed this way.
 */
export class FileSystemStorageAdapter implements StoragePort {
  readonly #getHandle: FileSystemHandleProvider;
  readonly #db: GymLogDatabase;
  #root: Folder | undefined;
  #permissionVerified = false;
  #permissionLost = false;
  /** The open folder picker, shared by every write waiting for it. */
  #picking: Promise<Folder | undefined> | undefined;
  #schemaChecked = false;
  /** Keyed by file path. */
  readonly #overlay = new Map<string, OverlayEntry>();
  /**
   * Exercises merged away or deleted while the catalogue lived in the
   * overlay. A queued catalogue knows nothing about the real file, so this
   * tells "never seen here" (keep the real record) from "removed here"
   * (don't bring it back) when the two are combined.
   */
  readonly #tombstonedExerciseIds = new Set<ExerciseId>();
  #unreadable: ReadonlySet<string> = new Set();
  readonly #statusListeners = new Set<() => void>();
  #announcedStatus = '';

  /**
   * `knownHandle` is a testability seam only — production (the
   * composition root) never passes it, always relying on the Dexie
   * handle-cache (research.md §2) to resolve a handle across a real
   * reload. When given, this instance treats the handle as already
   * resolved and verified, skipping both `getHandle()` and the Dexie
   * cache lookup entirely. The contract suite's "restart" simulation
   * (spec 003 tasks.md, `test/contract/storage-adapter-contract.ts`)
   * uses this to construct its "reader" instance directly from the
   * OPFS handle its own test harness already holds in memory, rather
   * than round-tripping it through IndexedDB — CI's Chromium build
   * reproducibly failed every scenario that read a
   * `FileSystemDirectoryHandle` back out of IndexedDB (never reproduced
   * locally, and unaffected by five different unrelated mitigations),
   * so the suite no longer relies on that specific mechanism to prove
   * what it actually cares about: does the *data* survive a restart.
   * The Dexie-cache path itself is still real production code, still
   * exercised by the dedicated permission-loss test
   * (`test/e2e/file-system-adapter.contract.spec.ts`), which does rely
   * on it and passes reliably.
   */
  constructor(
    getHandle: FileSystemHandleProvider,
    db: GymLogDatabase = new GymLogDatabase(),
    knownHandle?: Folder,
  ) {
    this.#getHandle = getHandle;
    this.#db = db;
    if (knownHandle) {
      this.#root = knownHandle;
      this.#permissionVerified = true;
    }
  }

  // Running an operation

  async #read<T>(
    operation: (root: Folder | undefined) => Promise<T>,
  ): Promise<T> {
    return this.#guard(async () => {
      const root = await this.#openFolder();
      if (root && (await readText(root, PENDING_BULK_WRITE_FILE))) {
        await this.#finishPendingChangeForRead(root);
      }
      return withFolderLock('shared', () => operation(root));
    });
  }

  async #write<T>(
    operation: (root: Folder | undefined) => Promise<T>,
  ): Promise<T> {
    return this.#guard(async () => {
      // Outside the lock: an open picker must not stop other tabs.
      const picked = await this.#pickFolderIfNone();
      return withFolderLock('exclusive', async () => {
        if (picked && !this.#root) await this.#adopt(picked);
        const root = await this.#openFolder();
        if (root) {
          await this.#prepare(root);
          await this.#flushOverlay(root);
        }
        return operation(root);
      });
    });
  }

  /** Like `#write`, for changes that make no sense in memory. */
  async #writeToFolder<T>(
    action: string,
    operation: (root: Folder) => Promise<T>,
  ): Promise<T> {
    return this.#write(async (root) => {
      if (!root) {
        throw new StorageError(
          `${action} needs File System Access permission — try again from a direct tap on ${action}.`,
        );
      }
      return operation(root);
    });
  }

  async #guard<T>(operation: () => Promise<T>): Promise<T> {
    try {
      const result = await operation();
      this.#permissionLost = false;
      return result;
    } catch (error) {
      const storageError = toStorageError(error);
      if (storageError.kind === 'permission-lost') {
        this.#permissionLost = true;
        this.#permissionVerified = false; // Ask again next time.
      }
      throw storageError;
    } finally {
      this.#announceStatus();
    }
  }

  // The folder

  /**
   * The chosen folder, if any — never calls `getHandle()`. Permission is
   * checked once and trusted until an operation is refused: querying it on
   * every call reproducibly crashed CI's Chromium under the contract suite.
   */
  async #openFolder(): Promise<Folder | undefined> {
    const root = await this.#rememberedFolder();
    if (!root) return undefined;
    if (!this.#permissionVerified) {
      await this.#assertPermission(root);
      this.#permissionVerified = true;
    }
    this.#root = root;
    return root;
  }

  async #rememberedFolder(): Promise<Folder | undefined> {
    if (this.#root) return this.#root;
    const cached = await this.#db.fileSystemHandle.get(
      FILE_SYSTEM_HANDLE_ROW_KEY,
    );
    return cached?.value;
  }

  /** Background permission check — never prompts (`docs/requirements.md` §7.5). */
  async #assertPermission(handle: Folder): Promise<void> {
    const permission = await handle.queryPermission({ mode: 'readwrite' });
    if (permission !== 'granted') throw permissionLost();
  }

  /** `undefined` when there already is a folder, or none was chosen: no
   * gesture to open the picker with, or the user closed it. */
  async #pickFolderIfNone(): Promise<Folder | undefined> {
    if (await this.#openFolder()) return undefined;
    this.#picking ??= this.#getHandle()
      .catch(() => undefined)
      .finally(() => {
        this.#picking = undefined;
      });
    return this.#picking;
  }

  /** Validated before it is remembered: a folder refused for being newer
   * must never be reused by the next call. */
  async #adopt(handle: Folder): Promise<void> {
    await this.#prepare(handle);
    await this.#db.fileSystemHandle.put({
      key: FILE_SYSTEM_HANDLE_ROW_KEY,
      value: handle,
    });
    this.#root = handle;
  }

  /** Finishes an interrupted change and brings the folder to the current
   * schema version. A folder from a newer version is refused untouched. */
  async #prepare(root: Folder): Promise<void> {
    if (!this.#schemaChecked) await this.#refuseNewerSchema(root);
    await this.#finishPendingChange(root);
    if (!this.#schemaChecked) await this.#migrateSchema(root);
    this.#schemaChecked = true;
  }

  // Files. Without a folder, `root` is `undefined` and the overlay stands in.

  /** Rejects on a damaged file, which stays reported until it can be read
   * again (spec 011 FR-007). */
  async #get<T>(
    root: Folder | undefined,
    path: string,
    isExpected?: (value: unknown) => boolean,
  ): Promise<T | undefined> {
    const queued = this.#overlay.get(path);
    if (queued) {
      return queued.kind === 'deleted' ? undefined : (queued.value as T);
    }
    return root ? this.#getStored<T>(root, path, isExpected) : undefined;
  }

  /** What the folder itself holds, whatever is queued: preparing a folder
   * must see its real files. */
  async #getStored<T>(
    root: Folder,
    path: string,
    isExpected?: (value: unknown) => boolean,
  ): Promise<T | undefined> {
    try {
      const value = await readJson<T>(root, path, isExpected);
      this.#reportReadable(path);
      return value;
    } catch (error) {
      if (isUnreadable(error)) this.#reportUnreadable(path);
      throw error;
    }
  }

  /** For files the app can do without: a damaged one counts as missing. */
  async #ifReadable<T>(reading: Promise<T>): Promise<T | undefined> {
    try {
      return await reading;
    } catch (error) {
      if (!isUnreadable(error)) throw error;
      return undefined;
    }
  }

  async #put(
    root: Folder | undefined,
    path: string,
    value: unknown,
  ): Promise<void> {
    if (!root) {
      this.#overlay.set(path, { kind: 'value', value });
      return;
    }
    await this.#keepCopyIfUnreadable(root, path);
    await writeJson(root, path, value);
    this.#overlay.delete(path); // Anything queued for it is now older.
  }

  async #remove(root: Folder | undefined, path: string): Promise<void> {
    if (!root) {
      this.#overlay.set(path, { kind: 'deleted' });
      return;
    }
    await this.#keepCopyIfUnreadable(root, path);
    await removeFile(root, path);
    this.#overlay.delete(path);
  }

  /** The draft and the settings are replaced as a whole, damaged or not:
   * logging must go on. The damaged original survives next to them. */
  async #keepCopyIfUnreadable(root: Folder, path: string): Promise<void> {
    if (!this.#unreadable.has(path)) return;
    const original = await readText(root, path);
    if (original !== undefined) {
      const copy = unreadableCopyName(path);
      await writeText(root, copy, original);
      this.#reportUnreadable(copy);
    }
    this.#reportReadable(path);
  }

  /** The stored catalogue, refusing a damaged one: callers build the next
   * catalogue from it, and would otherwise drop everything it holds. */
  async #catalogue(root: Folder | undefined): Promise<Exercise[]> {
    return (
      (await this.#get<Exercise[]>(root, EXERCISES_FILE, isStoredCatalogue)) ??
      []
    );
  }

  async #catalogueIfReadable(root: Folder | undefined): Promise<Exercise[]> {
    const exercises =
      (await this.#ifReadable(
        this.#get<Exercise[]>(root, EXERCISES_FILE, isStoredCatalogue),
      )) ?? [];
    return exercises
      .map(withTemplateDefaults)
      .map(migrateExerciseDefaultLoadType);
  }

  /** Every readable session file; the others are skipped and reported. */
  async #sessionFiles(
    root: Folder,
  ): Promise<{ path: string; session: Session }[]> {
    const files: { path: string; session: Session }[] = [];
    const unreadable: string[] = [];
    for (const path of await listJsonFiles(root, SESSIONS_DIR)) {
      try {
        const session = await readJson<Session>(root, path, isStoredSession);
        if (session) files.push({ path, session });
      } catch (error) {
        if (!isUnreadable(error)) throw error;
        unreadable.push(path);
      }
    }
    this.#unreadable = new Set([
      ...[...this.#unreadable].filter((p) => !p.startsWith(`${SESSIONS_DIR}/`)),
      ...unreadable,
    ]);
    return files;
  }

  /** What is stored, with what is still queued on top. */
  async #allSessions(root: Folder | undefined): Promise<Session[]> {
    const byPath = new Map<string, Session>();
    for (const { path, session } of root
      ? await this.#sessionFiles(root)
      : []) {
      byPath.set(path, session);
    }
    for (const [path, entry] of this.#overlay) {
      if (!path.startsWith(`${SESSIONS_DIR}/`)) continue;
      if (entry.kind === 'deleted') byPath.delete(path);
      else byPath.set(path, entry.value as Session);
    }
    // Reads never wait for a write to migrate the files (see `#migrateSchema`),
    // so a pre-v5 `band` load is normalized here (Copilot review, PR #39).
    return [...byPath.values()].map(migrateSessionBandLoads);
  }

  /** Moves everything held in memory to the folder. An entry leaves memory
   * only once it is written, so a failure halfway loses nothing. */
  async #flushOverlay(root: Folder): Promise<void> {
    for (const [path, entry] of [...this.#overlay]) {
      if (path === EXERCISES_FILE) continue;
      if (entry.kind === 'deleted') await removeFile(root, path);
      else await writeJson(root, path, entry.value);
      this.#overlay.delete(path);
    }
    await this.#flushQueuedCatalogue(root);
  }

  /** The queued catalogue was built without seeing the real one, so the two
   * are combined. A damaged real one is left alone, and the queue waits. */
  async #flushQueuedCatalogue(root: Folder): Promise<void> {
    const queued = this.#overlay.get(EXERCISES_FILE);
    if (queued?.kind !== 'value') return;
    const exercises = queued.value as Exercise[];
    const queuedIds = new Set(exercises.map((e) => e.id));
    let stored: Exercise[] | undefined;
    try {
      stored = await this.#getStored(root, EXERCISES_FILE, isStoredCatalogue);
    } catch (error) {
      if (isUnreadable(error)) return;
      throw error;
    }
    await writeJson(root, EXERCISES_FILE, [
      ...(stored ?? []).filter(
        (e) => !queuedIds.has(e.id) && !this.#tombstonedExerciseIds.has(e.id),
      ),
      ...exercises,
    ]);
    this.#overlay.delete(EXERCISES_FILE);
    this.#tombstonedExerciseIds.clear();
  }

  // Schema (only a write migrates: a read must not need a gesture)

  /** A damaged version file counts as the oldest version: migrating again
   * changes nothing, and refusing would block every save. */
  async #storedSchemaVersion(root: Folder): Promise<number> {
    try {
      const meta = await this.#getStored<StoredMeta>(
        root,
        META_FILE,
        isStoredMeta,
      );
      return meta?.schemaVersion ?? 0;
    } catch (error) {
      if (isUnreadable(error)) return 1;
      throw error;
    }
  }

  async #refuseNewerSchema(root: Folder): Promise<void> {
    const stored = await this.#storedSchemaVersion(root);
    if (decideSchemaAction(stored, CURRENT_SCHEMA_VERSION) !== 'refuse') return;
    throw new StorageError(
      `Stored schema version ${String(stored)} is newer than this app understands (current: ${String(CURRENT_SCHEMA_VERSION)}). Update the app before continuing — nothing has been written.`,
      undefined,
      'schema-too-new',
    );
  }

  /** The same steps as `IndexedDbStorageAdapter`'s `#checkSchema`, whose
   * comments say why the versions not listed here need no rewrite. */
  async #migrateSchema(root: Folder): Promise<void> {
    const stored = await this.#storedSchemaVersion(root);
    const migrating =
      decideSchemaAction(stored, CURRENT_SCHEMA_VERSION) === 'migrate';
    if (migrating && stored < 5) {
      // v1 -> v2 (ADR-0006): template defaults. v4 -> v5 (ADR-0016): no more
      // `band` loads, in the catalogue, the sessions and the draft.
      const exercises = await this.#ifReadable(
        this.#getStored<Exercise[]>(root, EXERCISES_FILE, isStoredCatalogue),
      );
      if (exercises) {
        await writeJson(
          root,
          EXERCISES_FILE,
          migrateExerciseCatalogueLoadType(
            migrateExerciseCatalogue(exercises, stored),
            stored,
          ),
        );
      }
      for (const { path, session } of await this.#sessionFiles(root)) {
        const migrated = migrateSessionBandLoads(session);
        if (JSON.stringify(migrated) !== JSON.stringify(session)) {
          await writeJson(root, path, migrated);
        }
      }
      const draft = await this.#ifReadable(
        this.#getStored<LoggingDraft>(root, DRAFT_FILE, isStoredDraft),
      );
      if (draft) {
        await writeJson(root, DRAFT_FILE, migrateDraftBandLoad(draft));
      }
    }
    // A folder never used before (0) adopts the current version too (FR-007a).
    if (migrating || stored === 0) {
      await this.#put(root, META_FILE, {
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });
    }
  }

  // Changes that touch several files

  async #applyAtomically(root: Folder, change: PendingChange): Promise<void> {
    await writeJson(root, PENDING_BULK_WRITE_FILE, change);
    await this.#apply(root, change);
    await removeFile(root, PENDING_BULK_WRITE_FILE);
  }

  /**
   * Finishes a change that was interrupted. One that can't be finished is
   * set aside, or it would fail again on every launch. Lack of space or
   * access can be solved, so those keep it pending and stop this write:
   * finishing it later would undo anything newer.
   */
  async #finishPendingChange(root: Folder): Promise<void> {
    try {
      const pending = await readJson<PendingChange>(
        root,
        PENDING_BULK_WRITE_FILE,
      );
      if (!pending) return;
      await this.#apply(root, pending);
      await removeFile(root, PENDING_BULK_WRITE_FILE);
    } catch (error) {
      const { kind } = toStorageError(error);
      if (kind === 'quota-exceeded' || kind === 'permission-lost') throw error;
      console.error('A pending change could not be finished', error);
      await this.#setPendingChangeAside(root);
    }
  }

  async #setPendingChangeAside(root: Folder): Promise<void> {
    const pending = await readText(root, PENDING_BULK_WRITE_FILE);
    if (pending === undefined) return;
    const name = setAsideFileName();
    await writeText(root, name, pending);
    await removeFile(root, PENDING_BULK_WRITE_FILE);
    this.#reportUnreadable(name);
  }

  /** Without space the change stays pending, and what is there can still
   * be read. */
  async #finishPendingChangeForRead(root: Folder): Promise<void> {
    try {
      await withFolderLock('exclusive', () => this.#finishPendingChange(root));
    } catch (error) {
      if (toStorageError(error).kind === 'permission-lost') throw error;
      console.error('A pending change is still waiting to finish', error);
    }
  }

  async #apply(root: Folder, change: PendingChange): Promise<void> {
    switch (change.kind) {
      case 'import':
        return this.#applyImport(root, change.input);
      case 'reset':
        return this.#applyReset(root, change);
      case 'delete-before':
        await this.#applyDeleteBefore(root, change.cutoff);
        return;
      case 'catalogue-change':
        return this.#putCatalogueChange(root, change);
      default:
        throw new StorageError('Unknown pending change.');
    }
  }

  async #applyImport(root: Folder, input: BulkImportInput): Promise<void> {
    if (input.exercises.length > 0) {
      const byId = new Map((await this.#catalogue(root)).map((e) => [e.id, e]));
      for (const exercise of input.exercises) byId.set(exercise.id, exercise);
      await writeJson(root, EXERCISES_FILE, [...byId.values()]);
    }
    for (const session of input.sessions) {
      await writeJson(root, sessionPath(session.id), session);
    }
    if (input.settings !== undefined) {
      await this.#put(root, SETTINGS_FILE, input.settings);
    }
    if (input.loggingDraft !== undefined) {
      await this.#put(root, DRAFT_FILE, input.loggingDraft);
    }
    await writeJson(root, META_FILE, { schemaVersion: input.schemaVersion });
  }

  async #applyReset(
    root: Folder,
    change: { seedExercises: Exercise[]; schemaVersion: number },
  ): Promise<void> {
    for (const path of await listJsonFiles(root, SESSIONS_DIR)) {
      await removeFile(root, path);
    }
    await writeJson(root, EXERCISES_FILE, change.seedExercises);
    await removeFile(root, DRAFT_FILE);
    await removeFile(root, SETTINGS_FILE);
    await writeJson(root, META_FILE, { schemaVersion: change.schemaVersion });
    this.#unreadable = new Set();
  }

  /** spec 010 FR-009/FR-009a/FR-010. An unreadable file has no known date,
   * so it stays. */
  async #applyDeleteBefore(root: Folder, cutoff: string): Promise<number> {
    const cutoffInstant = Date.parse(cutoff);
    const old = (await this.#sessionFiles(root)).filter(
      ({ session }) => Date.parse(session.dateTime) < cutoffInstant,
    );
    for (const { path } of old) await removeFile(root, path);
    return old.length;
  }

  async #putCatalogueChange(
    root: Folder | undefined,
    change: CatalogueChange,
  ): Promise<void> {
    await this.#put(root, EXERCISES_FILE, change.exercises);
    for (const session of change.sessions) {
      await this.#put(root, sessionPath(session.id), session);
    }
    if (change.draft) await this.#put(root, DRAFT_FILE, change.draft);
  }

  /** Replaces the catalogue and rewrites every record naming `goneId`. */
  async #removeFromCatalogue(
    root: Folder | undefined,
    goneId: ExerciseId,
    exercises: Exercise[],
    rewrite: <T extends Session | LoggingDraft>(record: T) => T,
  ): Promise<void> {
    const sessions = (await this.#allSessions(root))
      .filter((session) => referencesExercise(session, goneId))
      .map(rewrite);
    const draft = await this.#ifReadable(
      this.#get<LoggingDraft>(root, DRAFT_FILE, isStoredDraft),
    );
    const change: CatalogueChange = {
      exercises,
      sessions,
      ...(draft &&
        referencesExercise(draft, goneId) && { draft: rewrite(draft) }),
    };
    if (root) {
      await this.#applyAtomically(root, {
        kind: 'catalogue-change',
        ...change,
      });
    } else {
      this.#tombstonedExerciseIds.add(goneId);
      await this.#putCatalogueChange(root, change);
    }
  }

  // Sessions

  async saveSession(session: Session): Promise<void> {
    await this.#write((root) =>
      this.#put(root, sessionPath(session.id), session),
    );
  }

  async getSession(id: SessionId): Promise<Session | undefined> {
    return this.#read(async (root) => {
      const session = await this.#get<Session>(
        root,
        sessionPath(id),
        isStoredSession,
      );
      return session && migrateSessionBandLoads(session);
    });
  }

  async listSessions(range: DateRange): Promise<Session[]> {
    const from = Date.parse(range.from);
    const to = Date.parse(range.to);
    return this.#read(async (root) =>
      (await this.#allSessions(root)).filter((session) => {
        const dateTime = Date.parse(session.dateTime);
        return dateTime >= from && dateTime <= to;
      }),
    );
  }

  async deleteSession(id: SessionId): Promise<void> {
    await this.#write((root) => this.#remove(root, sessionPath(id)));
  }

  // Exercise catalogue

  async saveExercise(exercise: Exercise): Promise<void> {
    await this.#write(async (root) => {
      const others = (await this.#catalogue(root)).filter(
        (e) => e.id !== exercise.id,
      );
      await this.#put(root, EXERCISES_FILE, [...others, exercise]);
    });
  }

  async getExercise(id: ExerciseId): Promise<Exercise | undefined> {
    return (await this.listExercises()).find((e) => e.id === id);
  }

  async listExercises(): Promise<Exercise[]> {
    return this.#read((root) => this.#catalogueIfReadable(root));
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
    await this.#write(async (root) => {
      const exercises = await this.#catalogue(root);
      const loser = exercises.find((e) => e.id === loserId);
      if (!loser || !exercises.some((e) => e.id === survivorId)) {
        throw new StorageError(
          'mergeExercises: both survivorId and loserId must resolve to an existing Exercise.',
        );
      }
      await this.#removeFromCatalogue(
        root,
        loserId,
        exercises
          .filter((e) => e.id !== loserId)
          .map((e) =>
            e.id === survivorId
              ? { ...e, aliases: [...e.aliases, loser.canonicalName] }
              : e,
          ),
        (record) => repointExercise(record, loserId, survivorId),
      );
    });
  }

  async deleteExerciseCascade(id: ExerciseId): Promise<void> {
    await this.#write(async (root) => {
      const exercises = await this.#catalogue(root);
      const remaining = exercises.filter((e) => e.id !== id);
      if (remaining.length === exercises.length) {
        throw new StorageError(
          'deleteExerciseCascade: id must resolve to an existing Exercise.',
        );
      }
      await this.#removeFromCatalogue(root, id, remaining, (record) =>
        pruneExercise(record, id),
      );
    });
  }

  // The logging draft

  async saveDraft(draft: LoggingDraft): Promise<void> {
    await this.#write((root) => this.#put(root, DRAFT_FILE, draft));
  }

  async getDraft(): Promise<LoggingDraft | undefined> {
    return this.#read(async (root) => {
      const draft = await this.#ifReadable(
        this.#get<LoggingDraft>(root, DRAFT_FILE, isStoredDraft),
      );
      return draft && migrateDraftBandLoad(draft);
    });
  }

  async discardDraft(): Promise<void> {
    await this.#write((root) => this.#remove(root, DRAFT_FILE));
  }

  // Schema version

  async getSchemaVersion(): Promise<number> {
    return this.#read(async (root) =>
      root ? this.#storedSchemaVersion(root) : 0,
    );
  }

  async setSchemaVersion(version: number): Promise<void> {
    await this.#write((root) =>
      this.#put(root, META_FILE, { schemaVersion: version }),
    );
  }

  // Settings (spec 006 FR-001/002)

  async getSettings(): Promise<Settings | undefined> {
    return this.#read((root) =>
      this.#ifReadable(
        this.#get<Settings>(root, SETTINGS_FILE, isStoredSettings),
      ),
    );
  }

  async saveSettings(settings: Settings): Promise<void> {
    await this.#write((root) => this.#put(root, SETTINGS_FILE, settings));
  }

  // Changes to everything at once (spec 006 FR-011/FR-015-016, spec 010)

  async importBulk(input: BulkImportInput): Promise<void> {
    await this.#writeToFolder('Import', async (root) => {
      // Refused before the journal exists, not halfway through it.
      if (input.exercises.length > 0) await this.#catalogue(root);
      await this.#applyAtomically(root, { kind: 'import', input });
    });
  }

  async resetToFreshInstall(seedExercises: Exercise[]): Promise<void> {
    await this.#writeToFolder('Delete everything', (root) =>
      this.#applyAtomically(root, {
        kind: 'reset',
        seedExercises,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      }),
    );
  }

  async deleteSessionsBefore(cutoff: string): Promise<number> {
    return this.#writeToFolder('Delete old data', async (root) => {
      await writeJson(root, PENDING_BULK_WRITE_FILE, {
        kind: 'delete-before',
        cutoff,
      } satisfies PendingChange);
      const removed = await this.#applyDeleteBefore(root, cutoff);
      await removeFile(root, PENDING_BULK_WRITE_FILE);
      return removed;
    });
  }

  // Storage status (spec 009 FR-006-009/FR-017, spec 011 FR-002)

  /** Reports a lost permission instead of failing on it. */
  async getStorageStatus(): Promise<StorageStatus> {
    const handle = await this.#rememberedFolder();
    // No folder yet is not an error: it is asked for on the first save
    // (spec 009 User Story 2, Acceptance Scenario 4).
    const permission = handle
      ? await handle.queryPermission({ mode: 'readwrite' })
      : 'granted';
    return {
      kind: 'file-system',
      folderName: handle?.name,
      permission: permission === 'granted' ? 'granted' : 'needs-reconfirmation',
      unsavedChanges: this.#hasUnsavedChanges(),
      unreadableFiles: [...this.#unreadable],
    };
  }

  async reconfirmFileSystemAccess(): Promise<void> {
    const handle = await this.#rememberedFolder();
    if (handle) {
      const permission = await handle.requestPermission({ mode: 'readwrite' });
      if (permission !== 'granted') throw permissionLost();
      this.#root = handle;
      this.#permissionVerified = true;
      if (!this.#hasUnsavedChanges()) return;
    }
    // Writing is what asks for a folder and empties the overlay.
    await this.#write(async (root) => {
      if (!root) throw new StorageError('No folder was chosen.');
    });
  }

  onStorageStatusChange(listener: () => void): () => void {
    this.#statusListeners.add(listener);
    return () => this.#statusListeners.delete(listener);
  }

  /** The schema version alone is nothing the user would miss. */
  #hasUnsavedChanges(): boolean {
    return [...this.#overlay].some(
      ([path, entry]) => entry.kind === 'value' && path !== META_FILE,
    );
  }

  #reportUnreadable(path: string): void {
    this.#unreadable = new Set([...this.#unreadable, path]);
  }

  #reportReadable(path: string): void {
    this.#unreadable = new Set(
      [...this.#unreadable].filter((other) => other !== path),
    );
  }

  #announceStatus(): void {
    const status = JSON.stringify([
      this.#root !== undefined,
      this.#permissionLost,
      this.#hasUnsavedChanges(),
      [...this.#unreadable],
    ]);
    if (status === this.#announcedStatus) return;
    this.#announcedStatus = status;
    for (const listener of this.#statusListeners) listener();
  }
}

function isUnreadable(error: unknown): boolean {
  return error instanceof StorageError && error.kind === 'unreadable';
}

function permissionLost(): StorageError {
  return new StorageError(
    'File System Access permission was lost or revoked for this directory.',
    undefined,
    'permission-lost',
  );
}
