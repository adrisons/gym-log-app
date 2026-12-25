import type { Session } from '../../domain/session';
import type { Exercise } from '../../domain/exercise';
import type { SessionId, ExerciseId } from '../../domain/ids';
import { StorageError } from '../../application/errors';
import {
  SESSIONS_DIR,
  EXERCISES_FILE,
  META_FILE,
  sessionFileName,
} from './layout';
import {
  openDirectoryIfPresent,
  readAllJsonFiles,
  readJsonFile,
  removeFileIfPresent,
  runWrite,
  writeJsonFile,
} from './json-files';
import { migrateFolder, schemaActionOrRefuse } from './migrations';
import { replayPendingBulkWrite } from './bulk-write';
import {
  GymLogDatabase,
  FILE_SYSTEM_HANDLE_ROW_KEY,
} from '../indexed-db/schema';
import { CURRENT_SCHEMA_VERSION } from '../schema-version';

/** Acquires (or re-acquires, e.g. via a user gesture) the root directory handle. Never called except from `#resolveHandle` when no cached, still-permitted handle exists (spec 003 research.md §2). */
export type FileSystemHandleProvider = () => Promise<FileSystemDirectoryHandle>;

const SESSION_KEY_PREFIX = 'session:';

type OverlayEntry = { kind: 'value'; value: unknown } | { kind: 'deleted' };

/**
 * The folder the user chose for their data, or the lack of one.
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
 * reads return their "empty" result with no dialog. Only a *write* calls
 * `getHandle()`, as the last resort when nothing is cached.
 *
 * Gesture-gated acquisition and the write overlay: `showDirectoryPicker()`
 * requires a live user gesture, but this app's very first write can be a
 * schema-version migration (`#checkSchema`,
 * triggered lazily by whichever write happens first) rather than anything
 * the user directly asked for — so it can still land before the user has
 * done anything to click. (Before ADR-0009, an empty `LoggingDraft` was
 * also auto-created and saved the instant the logging screen opened —
 * spec 001's original `openLoggingForm` — which made this the common case
 * rather than the rare one; opening the form no longer writes anything by
 * itself, but the schema-check path still can, so the mechanism stays.)
 * Rather than reject that write (which would
 * deadlock the screen — it never renders the interactive controls a
 * gesture could come from), a `getHandle()` failure is treated as
 * "not yet available," not a hard error: the write is kept in `#overlay`
 * (in memory) and the call still resolves normally. The next write that
 * *does* carry a real gesture (the user's first tap — searching an
 * exercise, confirming a set) successfully acquires the handle and
 * flushes every buffered overlay entry to real files before proceeding —
 * so nothing is lost, and no dialog blocks app open (Principle II). A
 * handle that exists but has lost its permission grant
 * (`#assertPermission`) is a different, real failure (`kind:
 * 'permission-lost'`) and is never shadowed this way.
 */
export class DataFolder {
  readonly #getHandle: FileSystemHandleProvider;
  readonly #db: GymLogDatabase;
  #root: FileSystemDirectoryHandle | undefined;
  #permissionVerified = false;
  #schemaCheck: Promise<void> | undefined;
  readonly #overlay = new Map<string, OverlayEntry>();
  /**
   * Every exercise id ever removed by `mergeExercises` (the loser) or
   * `deleteExerciseCascade` while running against the `EXERCISES_FILE`
   * overlay. `#reconcileQueuedExercisesOnAcquire` can't otherwise tell "id
   * absent from the queued snapshot because shadow mode never touched it"
   * (keep the real on-disk record) apart from "absent because shadow mode
   * merged/deleted it away" (must NOT resurrect it from disk) — both look
   * identical from the queued array alone. This set is the difference.
   */
  readonly #tombstonedExerciseIds = new Set<ExerciseId>();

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
    knownHandle?: FileSystemDirectoryHandle,
  ) {
    this.#getHandle = getHandle;
    this.#db = db;
    if (knownHandle) {
      this.#root = knownHandle;
      this.#permissionVerified = true;
    }
  }

  /**
   * Returns the already-acquired handle, if any — never calls
   * `getHandle()`. Checks permission at most once per adapter instance
   * (research.md §2: "on every later *launch*" — a launch is one adapter
   * instance's lifetime, not every individual operation, which is what
   * this used to do: querying permission on literally every read/write
   * call reproducibly crashed CI's Chromium under this suite's restart
   * simulation, calling it many times per scenario). Once verified, later
   * calls reuse `#root` without re-querying. Real permission loss is
   * still caught — once — on this instance's first use, whether the
   * handle came from a fresh `getHandle()` acquisition or the persisted
   * cache.
   */
  async #tryDirectoryHandle(): Promise<FileSystemDirectoryHandle | undefined> {
    if (this.#root) {
      if (!this.#permissionVerified) {
        await this.#assertPermission(this.#root);
        this.#permissionVerified = true;
      }
      return this.#root;
    }
    const cached = await this.#db.fileSystemHandle.get(
      FILE_SYSTEM_HANDLE_ROW_KEY,
    );
    if (!cached) return undefined;
    await this.#assertPermission(cached.value);
    this.#permissionVerified = true;
    this.#root = cached.value;
    return this.#root;
  }

  /**
   * `force: false` (reads): returns the handle if already acquired, else
   * `undefined` — never calls `getHandle()`. `force: true` (writes):
   * additionally falls back to `getHandle()`; if that fails (most
   * commonly, no user gesture yet), returns `undefined` rather than
   * throwing — the caller writes to `#overlay` instead (see class doc
   * comment). On a successful fresh acquisition, flushes `#overlay` to
   * real files before returning the handle.
   */
  async resolveHandle(
    force: boolean,
  ): Promise<FileSystemDirectoryHandle | undefined> {
    const existing = await this.#tryDirectoryHandle();
    if (existing) return existing;
    if (!force) return undefined;

    let handle: FileSystemDirectoryHandle;
    try {
      handle = await this.#getHandle();
    } catch {
      return undefined;
    }
    // Validate before committing to this handle at all — a rejected
    // (schema-too-new) directory must never be cached, or the *next* call
    // would return it straight from `#tryDirectoryHandle`'s cache without
    // ever revalidating, silently bypassing the "write nothing" refusal.
    await this.#reconcileSchemaOnAcquire(handle);
    await this.#db.fileSystemHandle.put({
      key: FILE_SYSTEM_HANDLE_ROW_KEY,
      value: handle,
    });
    this.#root = handle;
    // Before flushing anything queued while this instance had no handle
    // at all: a queued *whole-file* write (`exercises.json`) was computed
    // by code that could not read the real file yet and so assumed it was
    // empty — flushing it as-is would silently discard every real
    // pre-existing record the check above just migrated. Reconciling it
    // against what's actually on disk first keeps both.
    await this.#reconcileQueuedExercisesOnAcquire(handle);
    await this.#flushOverlay(handle);
    return handle;
  }

  /**
   * A queued `EXERCISES_FILE` overlay write (from `saveExercise`/
   * `mergeExercises`/`deleteExerciseCascade` running with no handle
   * reachable yet) is a *whole-array* snapshot built from what those
   * methods could read at the time — which, with no handle, is nothing.
   * Flushing that snapshot as-is onto a directory that turns out to
   * already hold real records (this instance's first-ever real
   * acquisition) would silently drop every record the queued snapshot
   * didn't know about. Replaces the queued entry with a merge — the real
   * on-disk record for any id the overlay never touched, the overlay's
   * own record (already `withTemplateDefaults`-shaped, since it went
   * through the normal read/write path) for every id it did — so the
   * flush that follows writes the combined result instead.
   *
   * An id absent from the queued array is ambiguous on its own: it could
   * mean shadow mode never touched it (keep the real record), or that a
   * queued `mergeExercises`/`deleteExerciseCascade` call removed it (must
   * NOT resurrect it from disk — `#tombstonedExerciseIds` is exactly the
   * set of ids that fall in the second case).
   */
  async #reconcileQueuedExercisesOnAcquire(
    handle: FileSystemDirectoryHandle,
  ): Promise<void> {
    const queued = this.#overlay.get(EXERCISES_FILE);
    if (!queued || queued.kind !== 'value') return;
    const queuedExercises = queued.value as Exercise[];
    const realExercises =
      (await readJsonFile<Exercise[]>(handle, EXERCISES_FILE)) ?? [];
    const queuedIds = new Set(queuedExercises.map((e) => e.id));
    const merged = [
      ...realExercises.filter(
        (e) => !queuedIds.has(e.id) && !this.#tombstonedExerciseIds.has(e.id),
      ),
      ...queuedExercises,
    ];
    this.#overlay.set(EXERCISES_FILE, { kind: 'value', value: merged });
  }

  /**
   * Runs exactly once per instance, the moment a real directory handle is
   * first acquired via a live user gesture — which can happen well after
   * this same instance already ran `#checkSchema` in shadow mode (no
   * handle reachable at all, e.g. the mount-time draft save that has no
   * gesture to work with yet). That shadow-mode check can only guess
   * "never initialized" (there is nothing to read) and may have queued a
   * `META_FILE` overlay write claiming `CURRENT_SCHEMA_VERSION` — a guess
   * that is simply wrong if the directory the user goes on to pick
   * already holds real v1 data: flushing that guess as-is would mark the
   * store "already migrated" without ever having backfilled its actual
   * `exercises.json`, permanently skipping the migration this session
   * should have run.
   *
   * Fixes this by re-deriving the schema action from the real,
   * newly-reachable files (bypassing the overlay entirely, since it may
   * hold exactly the stale guess being corrected here) before any queued
   * write is flushed on top of it, and discarding any shadow-mode
   * `META_FILE` guess in favor of whatever this real check produces.
   */
  async #reconcileSchemaOnAcquire(
    handle: FileSystemDirectoryHandle,
  ): Promise<void> {
    this.#overlay.delete(META_FILE);
    const realMeta = await readJsonFile<{ schemaVersion: number }>(
      handle,
      META_FILE,
    );
    const stored = realMeta?.schemaVersion ?? 0;
    const action = schemaActionOrRefuse(stored);
    if (action === 'migrate') await migrateFolder(handle, stored);
    if (action === 'migrate' || stored === 0) {
      await writeJsonFile(handle, META_FILE, {
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });
    }
    // Whatever `ensureSchemaCheckedForWrite` had cached (a shadow-mode
    // run, or nothing yet) is now superseded by this real check.
    this.#schemaCheck = Promise.resolve();
  }

  async #flushOverlay(root: FileSystemDirectoryHandle): Promise<void> {
    if (this.#overlay.size === 0) return;
    const entries = [...this.#overlay];
    this.#overlay.clear();
    for (const [key, entry] of entries) {
      const isSession = key.startsWith(SESSION_KEY_PREFIX);
      const path = isSession
        ? sessionFileName(key.slice(SESSION_KEY_PREFIX.length) as SessionId)
        : key;
      const dir = isSession
        ? await root.getDirectoryHandle(SESSIONS_DIR, { create: true })
        : root;
      if (entry.kind === 'deleted') await removeFileIfPresent(dir, path);
      else await writeJsonFile(dir, path, entry.value);
    }
  }

  /** Background permission check — never prompts (`docs/requirements.md` §7.5). */
  async #assertPermission(handle: FileSystemDirectoryHandle): Promise<void> {
    const permission = await handle.queryPermission({ mode: 'readwrite' });
    if (permission !== 'granted') {
      throw new StorageError(
        'File System Access permission was lost or revoked for this directory.',
        undefined,
        'permission-lost',
      );
    }
  }

  /**
   * Write paths only. Not cached across a failed (shadow-mode) attempt —
   * `??=` only "sticks" once `#checkSchema` actually completes without
   * needing a handle it couldn't get, so a later write retries for real.
   */
  ensureSchemaCheckedForWrite(): Promise<void> {
    this.#schemaCheck ??= this.#checkSchema().catch((error: unknown) => {
      this.#schemaCheck = undefined;
      throw error;
    });
    return this.#schemaCheck;
  }

  async #checkSchema(): Promise<void> {
    // Finish any bulk write a prior session was interrupted mid-operation
    // (spec 006 research.md §2) before doing anything else on this write
    // path — a stale journal describes writes that must land before the
    // normal schema-version read/migrate logic below is meaningful.
    await this.#replayPendingBulkWriteIfAny();
    const stored = await this.readSchemaVersion(true);
    const action = schemaActionOrRefuse(stored);
    if (action === 'migrate') {
      const root = await this.resolveHandle(true);
      if (root) await migrateFolder(root, stored);
    }
    if (action === 'migrate' || stored === 0) {
      // See IndexedDbStorageAdapter's #checkSchema for the full rationale
      // — the never-initialized sentinel (stored === 0) needs the same
      // "adopt current version" write FR-007a requires, not just a real
      // 'migrate' transition.
      await this.writeJson(META_FILE, {
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });
    }
  }

  async readSchemaVersion(forceHandle: boolean): Promise<number> {
    const meta = await this.readJson<{ schemaVersion: number }>(
      META_FILE,
      forceHandle,
    );
    return meta?.schemaVersion ?? 0;
  }

  // Top-level files. Sessions live under their own subdirectory, below.

  /** `forceHandle: false` (the default) never triggers a picker — used by every read method (FR-004a). */
  async readJson<T>(path: string, forceHandle = false): Promise<T | undefined> {
    const overlayEntry = this.#overlay.get(path);
    if (overlayEntry) {
      return overlayEntry.kind === 'deleted'
        ? undefined
        : (overlayEntry.value as T);
    }
    const root = await this.resolveHandle(forceHandle);
    if (!root) return undefined;
    return readJsonFile<T>(root, path);
  }

  async writeJson(path: string, value: unknown): Promise<void> {
    const root = await this.resolveHandle(true);
    if (!root) {
      this.#overlay.set(path, { kind: 'value', value });
      return;
    }
    await writeJsonFile(root, path, value);
  }

  async deleteFile(path: string): Promise<void> {
    const root = await this.resolveHandle(true);
    if (!root) {
      this.#overlay.set(path, { kind: 'deleted' });
      return;
    }
    await removeFileIfPresent(root, path);
  }

  /** Never triggers a picker: used by read methods only. */
  async #getSessionsDir(): Promise<FileSystemDirectoryHandle | undefined> {
    const root = await this.resolveHandle(false);
    return root && openDirectoryIfPresent(root, SESSIONS_DIR);
  }

  async writeSession(session: Session): Promise<void> {
    const root = await this.resolveHandle(true);
    if (!root) {
      this.#overlay.set(`${SESSION_KEY_PREFIX}${session.id}`, {
        kind: 'value',
        value: session,
      });
      return;
    }
    const dir = await runWrite(() =>
      root.getDirectoryHandle(SESSIONS_DIR, { create: true }),
    );
    await writeJsonFile(dir, sessionFileName(session.id), session);
  }

  async readSession(id: SessionId): Promise<Session | undefined> {
    const queued = this.#overlay.get(`${SESSION_KEY_PREFIX}${id}`);
    if (queued) {
      return queued.kind === 'deleted' ? undefined : (queued.value as Session);
    }
    const dir = await this.#getSessionsDir();
    return dir && readJsonFile<Session>(dir, sessionFileName(id));
  }

  async readAllSessions(): Promise<Session[]> {
    if (!(await this.#tryDirectoryHandle())) {
      return [...this.#overlay].flatMap(([key, entry]) =>
        key.startsWith(SESSION_KEY_PREFIX) && entry.kind === 'value'
          ? [entry.value as Session]
          : [],
      );
    }
    const dir = await this.#getSessionsDir();
    if (!dir) return [];
    return (await readAllJsonFiles<Session>(dir)).map(({ value }) => value);
  }

  async deleteSession(id: SessionId): Promise<void> {
    const root = await this.resolveHandle(true);
    if (!root) {
      this.#overlay.set(`${SESSION_KEY_PREFIX}${id}`, { kind: 'deleted' });
      return;
    }
    const dir = await runWrite(() =>
      openDirectoryIfPresent(root, SESSIONS_DIR),
    );
    if (dir) await removeFileIfPresent(dir, sessionFileName(id));
  }

  /** Keeps a merged-away or deleted exercise from coming back when a folder
   * is chosen later (`#tombstonedExerciseIds`). */
  markExerciseRemoved(id: ExerciseId): void {
    this.#tombstonedExerciseIds.add(id);
  }

  /** Uses `handle`, whose permission the user has just granted. */
  adopt(handle: FileSystemDirectoryHandle): void {
    this.#root = handle;
    this.#permissionVerified = true;
  }

  /**
   * Whichever handle is already cached — `this.#root`, or the Dexie
   * handle-cache — without forcing acquisition (no picker) and without
   * throwing on a lost permission (unlike `#tryDirectoryHandle`, which
   * `#assertPermission`s and throws). Used only by `getStorageStatus`/
   * `reconfirmFileSystemAccess`, which report/act on permission state
   * themselves rather than treating it as a hard failure.
   */
  async resolveHandleForStatus(): Promise<
    FileSystemDirectoryHandle | undefined
  > {
    if (this.#root) return this.#root;
    const cached = await this.#db.fileSystemHandle.get(
      FILE_SYSTEM_HANDLE_ROW_KEY,
    );
    return cached?.value;
  }

  /** Replayed on the next write-path schema check if a journal is found —
   * re-applying the same target-file writes is idempotent, so this simply
   * finishes whatever `importBulk`/`resetToFreshInstall` call was cut off
   * (spec 006 research.md §2). Forces a handle if one isn't already
   * resolved — safe here because this only runs from a write path, which
   * already carries a gesture. */
  async #replayPendingBulkWriteIfAny(): Promise<void> {
    const root = await this.resolveHandle(true);
    await this.#replayPendingBulkWriteAtRoot(root);
  }

  /**
   * The read-path counterpart: a read must never
   * force a handle (FR-004a), but if one is *already* resolved — this
   * instance already wrote successfully before, or the directory handle
   * was reused from the Dexie cache with no picker involved — a read that
   * skipped this check could otherwise observe the mixed, partially-applied
   * state a prior `importBulk`/`resetToFreshInstall` left behind if it was
   * interrupted after replacing some target files but not others. Called
   * at the top of every read method.
   */
  async finishPendingBulkWrite(): Promise<void> {
    const root = await this.#tryDirectoryHandle();
    await this.#replayPendingBulkWriteAtRoot(root);
  }

  async #replayPendingBulkWriteAtRoot(
    root: FileSystemDirectoryHandle | undefined,
  ): Promise<void> {
    if (!root) return;
    const replayed = await replayPendingBulkWrite(root);
    if (replayed?.kind === 'reset') this.dropQueuedSessions();
  }

  /** After a reset, no session still waiting for a folder may come back. */
  dropQueuedSessions(): void {
    for (const key of [...this.#overlay.keys()]) {
      if (key.startsWith(SESSION_KEY_PREFIX)) this.#overlay.delete(key);
    }
  }
}
