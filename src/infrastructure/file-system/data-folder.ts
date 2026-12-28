import type { Exercise } from '../../domain/exercise';
import type { ExerciseId } from '../../domain/ids';
import type { Session } from '../../domain/session';
import type {
  DraftVersion,
  LoggingDraft,
} from '../../application/ports/storage-port';
import {
  assertDraftLoggable,
  assertDraftUnchanged,
  assertSessionUnchanged,
} from '../../application/stored-changes';
import {
  migrateDraftBandLoad,
  migrateSessionBandLoads,
} from '../../application/schema-migration';
import type { StorageStatus } from '../../application/ports/storage-status';
import {
  DEFAULT_SETTINGS,
  type Settings,
} from '../../application/ports/settings';
import { StorageError } from '../../application/errors';
import { settleImportedCategories } from '../../application/catalogue/categories';
import { referencesExercise } from '../../application/logging/exercise-references';
import {
  GymLogDatabase,
  FILE_SYSTEM_HANDLE_ROW_KEY,
} from '../indexed-db/schema';
import { applyChange, schemaVersionAfter } from './bulk-write';
import type { PendingChange } from './bulk-write';
import { LayeredFiles, StoredFiles } from './data-files';
import type { DataFiles, FileChanges } from './data-files';
import { withFolderLock } from './folder-lock';
import {
  ifReadable,
  isLocked,
  isUnreadable,
  toStorageError,
} from './json-files';
import {
  DRAFT_FILE,
  EXERCISES_FILE,
  META_FILE,
  PENDING_BULK_WRITE_FILE as PENDING_FILE,
  sessionPath,
  SESSIONS_DIR,
  setAsideFileName,
  SETTINGS_FILE,
} from './layout';
import { SettingsChanges } from './settings-changes';
import {
  migrateFiles,
  refuseNewerSchema,
  refuseNewerVersion,
} from './migrations';

/** Acquires the root directory handle. Only called by a write, or by
 * `reconnect`, when no folder was chosen yet (spec 003 research.md §2). */
export type FileSystemHandleProvider = () => Promise<FileSystemDirectoryHandle>;

type Folder = FileSystemDirectoryHandle;

interface AtomicOptions {
  /** The name of an action that makes no sense in memory. */
  needsFolder?: string;
  /** Everything there was is deleted. */
  startsOver?: boolean;
  /** It writes exercises of its own, so an empty folder needs no samples. */
  bringsCatalogue?: boolean;
}

/**
 * The folder the user chose for their data, or the lack of one.
 *
 * Every operation runs through `read`, `write` or `applyAtomically`, which
 * own the folder lock, unfinished changes, error translation and the status
 * (ADR-0035). Private methods assume they already hold the lock.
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
 * The sample exercises are held apart from that queue until a folder with no
 * catalogue can take them (ADR-0047): they are nothing the user would lose.
 *
 * With no folder, writes are queued in memory: `showDirectoryPicker()` needs
 * a live user gesture and the user may cancel it, and rejecting the write
 * would block logging (Principle II). The status then says `unsavedChanges`,
 * and the first write that gets a folder moves the queue to it. A folder that
 * lost its permission is a different, real failure (`'permission-lost'`),
 * never shadowed this way.
 */
export class DataFolder {
  readonly #getHandle: FileSystemHandleProvider;
  readonly #db: GymLogDatabase;
  #root: Folder | undefined;
  #permissionVerified = false;
  #permissionLost = false;
  /** The open folder picker, shared by every write waiting for it. */
  #picking: Promise<Folder | undefined> | undefined;
  /** The folder whose schema was checked: another one needs its own check. */
  #prepared: Folder | undefined;
  #inspected: Folder | undefined;
  /** Written while there was no folder. */
  readonly #queue: FileChanges = new Map();
  /**
   * Exercises merged away or deleted while the catalogue was queued. A
   * queued catalogue knows nothing about the real file, so this tells "never
   * seen here" (keep the real record) from "removed here" (don't bring it
   * back) when the two are combined.
   */
  readonly #tombstonedExerciseIds = new Set<ExerciseId>();
  /** The sample exercises offered in this visit, less those removed. */
  #samples: Exercise[] = [];
  /** No folder has been looked at for them yet. */
  #samplesPending = false;
  readonly #settingsChanges = new SettingsChanges(DEFAULT_SETTINGS);
  /** Files of the folder that the app hasn't read yet in this visit. */
  readonly #unseen = new Set<string>();
  readonly #unreadable = new Set<string>();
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

  async read<T>(operation: (files: DataFiles) => Promise<T>): Promise<T> {
    return this.#guard(async () => {
      // Opened under the lock: another call may be choosing it right now.
      const done = await withFolderLock('shared', async () => {
        const root = await this.#openFolder();
        if (!root) return { result: await operation(this.#queuedFiles()) };
        const stored = this.#storedFiles(root);
        if (await hasPendingChange(stored)) return { unfinishedIn: stored };
        return { result: await operation(await this.#withQueue(stored)) };
      });
      if (!done.unfinishedIn) return done.result;
      return withFolderLock('exclusive', async () => {
        const files = await this.#afterPendingChange(done.unfinishedIn);
        return operation(await this.#withQueue(files));
      });
    });
  }

  async write<T>(operation: (files: DataFiles) => Promise<T>): Promise<T> {
    return this.#write((stored) => operation(stored ?? this.#queuedFiles()));
  }

  /** See `StoragePort.seedCatalogue`. */
  async offerSamples(samples: Exercise[]): Promise<void> {
    const chosen = (await this.#rememberedFolder()) !== undefined;
    if (chosen) {
      const stored = await this.read((files) =>
        files.get<Exercise[]>(EXERCISES_FILE),
      );
      if (stored?.length) return;
    }
    if (this.#samplesPending) return; // Offered already.
    this.#samples = structuredClone(samples);
    this.#samplesPending = true;
    // With no folder, writing would open the dialog.
    if (chosen) await this.write(() => Promise.resolve());
  }

  async writeSession(
    session: Session,
    replacing?: Session | null,
  ): Promise<void> {
    await this.#write(async (stored) => {
      const files = stored ?? this.#queuedFiles();
      const path = sessionPath(session.id);
      if (replacing !== undefined) {
        await checkIfReadable(files.get<Session>(path), (found) =>
          assertSessionUnchanged(
            found && migrateSessionBandLoads(found),
            session,
            replacing,
          ),
        );
      }
      if (stored) await this.#storeNamedSamples(stored, session);
      await files.put(path, session);
    });
  }

  /** The workout first: cut off in between, the draft is still there and
   * logging it again writes the same workout. */
  async logDraft(
    session: Session,
    replacing?: DraftVersion | null,
  ): Promise<void> {
    await this.#write(async (stored) => {
      const files = stored ?? this.#queuedFiles();
      if (replacing !== undefined) {
        await this.#checkDraft(files, (found) =>
          assertDraftLoggable(found, replacing),
        );
      }
      if (stored) {
        await this.#storeNamedSamples(stored, session);
        await this.#keepUnseenDraft(stored, undefined);
      }
      await files.put(sessionPath(session.id), session);
      await files.remove(DRAFT_FILE);
    });
  }

  /** Applies the change `plan` returns, completely or not at all. */
  async applyAtomically(
    plan: (files: DataFiles) => Promise<PendingChange>,
    {
      needsFolder,
      startsOver = false,
      bringsCatalogue = false,
    }: AtomicOptions = {},
  ): Promise<void> {
    await this.#write(
      async (stored, foundData) => {
        if (!stored) {
          if (needsFolder) {
            throw new StorageError(
              `${needsFolder} needs File System Access permission — try again from a direct tap on ${needsFolder}.`,
            );
          }
          const change = await plan(this.#queuedFiles());
          if (change.kind === 'catalogue-change') {
            this.#tombstonedExerciseIds.add(change.removedId);
            this.#forgetSample(change.removedId);
          }
          return applyChange(this.#queuedFiles(), change);
        }
        if (foundData) {
          // The user approved it looking at something else.
          throw new StorageError(
            'Your folder was opened just now and it already had data. Nothing else has changed: check it and try again.',
          );
        }
        const change = await plan(stored);
        await checkTargets(stored, change);
        if (startsOver && !(await ifReadable(stored.get(PENDING_FILE)))) {
          await stored.erase(PENDING_FILE); // Damaged: not worth a copy now.
        }
        await stored.put(PENDING_FILE, change);
        // From here on the change will be finished, now or later, so what was
        // waiting for the folder must not come back.
        if (startsOver) {
          this.#queue.clear();
          this.#samples = [];
          this.#samplesPending = false;
        }
        if (change.kind === 'catalogue-change') {
          this.#forgetSample(change.removedId);
        }
        if (change.kind === 'import') {
          for (const { from } of change.input.replacedExercises ?? []) {
            this.#forgetSample(from);
          }
        }
        try {
          await applyChange(stored, change);
          await stored.erase(PENDING_FILE);
        } catch (error) {
          const failure = toStorageError(error);
          failure.finishesLater = true;
          throw failure;
        }
      },
      { startsOver, bringsCatalogue },
    );
  }

  /** `startsOver` skips what the operation is about to delete anyway, which
   * may be the very thing that doesn't fit on the device. */
  async #write<T>(
    operation: (
      stored: StoredFiles | undefined,
      /** The folder is new to this visit, and wasn't empty. */
      foundData: boolean,
    ) => Promise<T>,
    { startsOver = false, bringsCatalogue = false }: AtomicOptions = {},
  ): Promise<T> {
    return this.#guard(async () => {
      const wasOpen = this.#root !== undefined;
      // Outside the lock: an open picker must not stop other tabs.
      const picked = await this.#pickFolderIfNone();
      return withFolderLock('exclusive', async () => {
        const prepare = (root: Folder) =>
          startsOver ? this.#refuseNewer(root) : this.#prepare(root);
        if (picked && !this.#root) {
          await this.#refuseSecondFolder(picked);
          await this.#adopt(picked, prepare);
        }
        const root = await this.#openFolder();
        if (!root) return operation(undefined, false);
        await prepare(root);
        const stored = this.#storedFiles(root);
        const foundData = !wasOpen && (await stored.hasData());
        if (!startsOver) {
          // Before the queue, which may hold changes to them.
          if (!bringsCatalogue) await this.#storeSamples(stored);
          await this.#emptyQueue(stored, bringsCatalogue);
        }
        return operation(stored, foundData);
      });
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
    this.#use(root);
    if (this.#inspected !== root) {
      await this.#storedFiles(root).reportKept();
      this.#inspected = root;
    }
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

  /** Another tab may have chosen one while this dialog was open. Using both
   * would leave data in one that no later visit opens. */
  async #refuseSecondFolder(picked: Folder): Promise<void> {
    const chosen = await this.#rememberedFolder();
    if (chosen && !(await chosen.isSameEntry(picked))) {
      throw new StorageError(
        `Another tab has just chosen the folder “${chosen.name}”. Try again to save there.`,
      );
    }
  }

  /** Validated before it is remembered: a folder refused for being newer
   * must never be reused by the next call. */
  async #adopt(
    handle: Folder,
    prepare: (root: Folder) => Promise<void>,
  ): Promise<void> {
    await prepare(handle);
    await this.#db.fileSystemHandle.put({
      key: FILE_SYSTEM_HANDLE_ROW_KEY,
      value: handle,
    });
    this.#use(handle);
  }

  /** Whoever chose it, now or before, this app hasn't read it yet. */
  #use(folder: Folder): void {
    if (!this.#root) this.#unseen.add(DRAFT_FILE).add(SETTINGS_FILE);
    this.#root = folder;
  }

  /** Finishes an interrupted change and brings the folder to the current
   * schema version. A folder from a newer version is refused untouched. */
  async #prepare(root: Folder): Promise<void> {
    const stored = this.#storedFiles(root);
    if (this.#prepared !== root) await refuseNewerSchema(stored);
    await this.#finishPendingChange(stored);
    if (this.#prepared !== root) await migrateFiles(stored);
    this.#prepared = root;
  }

  async #refuseNewer(root: Folder): Promise<void> {
    const stored = this.#storedFiles(root);
    await refuseNewerSchema(stored);
    const change = await ifReadable(stored.get<PendingChange>(PENDING_FILE));
    if (change) refuseNewerVersion(schemaVersionAfter(change) ?? 0);
  }

  #storedFiles(root: Folder): StoredFiles {
    return new StoredFiles(root, this.#unreadable);
  }

  // Changes waiting for a folder

  #queuedFiles(): DataFiles {
    return new LayeredFiles(this.#queue, undefined, this.#sampleCatalogue);
  }

  /** The catalogue while there is none anywhere. Read only, so the samples
   * never become a change. */
  readonly #sampleCatalogue = (path: string): Exercise[] | undefined =>
    path === EXERCISES_FILE && this.#samples.length > 0
      ? structuredClone(this.#samples)
      : undefined;

  /** What a read sees while something is still queued. */
  async #withQueue(files: DataFiles): Promise<DataFiles> {
    if (this.#queue.size === 0 && !this.#samplesPending) return files;
    // An empty folder they couldn't be written to yet still lists them.
    const view = new LayeredFiles(
      new Map(this.#queue),
      files,
      this.#samplesPending ? this.#sampleCatalogue : undefined,
    );
    const catalogue = await ifReadable(this.#combinedCatalogue(files));
    if (catalogue) await view.put(EXERCISES_FILE, catalogue);
    return view;
  }

  /** The queued catalogue was built without seeing the real one. Samples the
   * user didn't touch stay out of a folder that has, or is getting, its own. */
  async #combinedCatalogue(
    files: DataFiles,
    bringsCatalogue = false,
  ): Promise<Exercise[] | undefined> {
    const change = this.#queue.get(EXERCISES_FILE);
    if (change?.kind !== 'value') return undefined;
    const stored = (await files.get<Exercise[]>(EXERCISES_FILE)) ?? [];
    let queued = change.value as Exercise[];
    if (stored.length > 0 || bringsCatalogue) {
      queued = queued.filter((e) => !this.#isUntouchedSample(e));
    }
    const queuedIds = new Set(queued.map((e) => e.id));
    const kept = stored.filter(
      (e) => !queuedIds.has(e.id) && !this.#tombstonedExerciseIds.has(e.id),
    );
    return [...kept, ...settleImportedCategories(queued, kept)];
  }

  /** Moves the queue to the folder. A file leaves the queue only once it is
   * written, so a failure halfway loses nothing. */
  async #emptyQueue(
    stored: StoredFiles,
    bringsCatalogue: boolean,
  ): Promise<void> {
    this.#queue.delete(META_FILE); // The folder's own version is the true one.
    for (const [path, change] of [...this.#queue]) {
      if (change.kind === 'deleted') continue; // Nothing below to delete from.
      let value = change.value;
      if (path === EXERCISES_FILE) {
        const catalogue = await ifReadable(
          this.#combinedCatalogue(stored, bringsCatalogue),
        );
        // The real one is damaged: it is left alone, and this one waits.
        if (!catalogue) continue;
        value = catalogue;
      }
      if (path === DRAFT_FILE || path.startsWith(`${SESSIONS_DIR}/`)) {
        await this.#storeNamedSamples(
          stored,
          change.value as Session | LoggingDraft,
        );
      }
      if (path === DRAFT_FILE) {
        await this.#keepUnseenDraft(stored, change.value as LoggingDraft);
      }
      if (path === SETTINGS_FILE) {
        value = await this.#reconciledSettings(stored);
      }
      await stored.put(path, value);
      this.#queue.delete(path);
      if (path === EXERCISES_FILE) this.#tombstonedExerciseIds.clear();
    }
  }

  // The sample exercises (ADR-0047)

  /** Gives them to a folder that has no exercise. One with a damaged
   * catalogue is left alone. */
  async #storeSamples(stored: StoredFiles): Promise<void> {
    if (!this.#samplesPending) return;
    const catalogue = await ifReadableCatalogue(stored);
    if (catalogue?.length === 0 && this.#samples.length > 0) {
      await stored.put(EXERCISES_FILE, this.#samples);
    }
    if (catalogue) this.#samplesPending = false;
  }

  /** A folder never names an exercise it doesn't have: a sample that
   * `content` names is added first. */
  async #storeNamedSamples(
    stored: StoredFiles,
    content: Session | LoggingDraft,
  ): Promise<void> {
    const named = this.#samples.filter((sample) =>
      referencesExercise(content, sample.id),
    );
    if (named.length === 0) return;
    const catalogue = await ifReadableCatalogue(stored);
    if (!catalogue) return;
    const known = new Set(catalogue.map(({ id }) => id));
    const missing = named.filter(({ id }) => !known.has(id));
    if (missing.length > 0) {
      await stored.put(EXERCISES_FILE, [...catalogue, ...missing]);
    }
  }

  #isUntouchedSample(exercise: Exercise): boolean {
    const sample = this.#samples.find(({ id }) => id === exercise.id);
    return JSON.stringify(sample) === JSON.stringify(exercise);
  }

  /** One merged away or deleted must not come back. */
  #forgetSample(id: ExerciseId): void {
    this.#samples = this.#samples.filter((sample) => sample.id !== id);
  }

  // What a folder chosen in this visit already held

  /** Call it when the app reads the draft or the preferences. One still
   * queued hides what the folder holds. */
  markSeen(path: string): void {
    if (this.#root && !this.#queue.has(path)) this.#unseen.delete(path);
  }

  /** `undefined` discards it. */
  async writeDraft(
    draft: LoggingDraft | undefined,
    replacing?: DraftVersion | null,
  ): Promise<void> {
    await this.#write(async (stored) => {
      if (replacing !== undefined) {
        await this.#checkDraft(stored ?? this.#queuedFiles(), (found) =>
          assertDraftUnchanged(found, draft, replacing),
        );
      }
      if (stored && draft) await this.#storeNamedSamples(stored, draft);
      if (stored) await this.#keepUnseenDraft(stored, draft);
      const files = stored ?? this.#queuedFiles();
      await (draft ? files.put(DRAFT_FILE, draft) : files.remove(DRAFT_FILE));
    });
  }

  async writeSettings(settings: Settings): Promise<void> {
    this.#settingsChanges.add(settings);
    await this.#write(async (stored) => {
      if (!stored) return this.#queuedFiles().put(SETTINGS_FILE, settings);
      const value = this.#unseen.has(SETTINGS_FILE)
        ? await this.#reconciledSettings(stored)
        : settings;
      await stored.put(SETTINGS_FILE, value);
    });
  }

  /** The folder may hold a workout left unfinished on another visit, which
   * the app never offered: replacing or discarding it needs a copy. */
  async #keepUnseenDraft(
    stored: StoredFiles,
    next: LoggingDraft | undefined,
  ): Promise<void> {
    if (!this.#unseen.has(DRAFT_FILE)) return;
    const existing = await ifReadable(stored.get<LoggingDraft>(DRAFT_FILE));
    if (existing && existing.id !== next?.id) await stored.keep(DRAFT_FILE);
    this.#unseen.delete(DRAFT_FILE);
  }

  /** One the app never read is nobody's change to protect: a copy of it is
   * kept instead (`#keepUnseenDraft`). */
  async #checkDraft(
    files: DataFiles,
    check: (found: LoggingDraft | undefined) => void,
  ): Promise<void> {
    if (this.#unseen.has(DRAFT_FILE)) return;
    await checkIfReadable(files.get<LoggingDraft>(DRAFT_FILE), (found) =>
      check(found && migrateDraftBandLoad(found)),
    );
  }

  async #reconciledSettings(stored: StoredFiles): Promise<Settings> {
    return this.#settingsChanges.over(
      await ifReadable(stored.get<Settings>(SETTINGS_FILE)),
    );
  }

  // Interrupted changes

  /**
   * Finishes a change that was interrupted. One that can never be finished is
   * set aside, or it would fail again on every launch. Anything else (no
   * space, no access, a busy file) keeps it pending and stops this write:
   * finishing it later would undo anything newer.
   */
  async #finishPendingChange(stored: StoredFiles): Promise<void> {
    try {
      const change = await stored.get<PendingChange>(PENDING_FILE);
      if (!change) return;
      refuseNewerVersion(schemaVersionAfter(change) ?? 0);
      await checkTargets(stored, change);
      await applyChange(stored, change);
    } catch (error) {
      if (!isPermanent(error)) throw error;
      console.error('A pending change can not be finished', error);
      await stored.keep(PENDING_FILE, setAsideFileName());
    }
    await stored.erase(PENDING_FILE);
  }

  /** The files once the pending change is finished. If it can't be yet, they
   * are shown as if it were, never half changed. */
  async #afterPendingChange(stored: StoredFiles): Promise<DataFiles> {
    try {
      await refuseNewerSchema(stored);
      await this.#finishPendingChange(stored);
      return stored;
    } catch (error) {
      const { kind, cause } = toStorageError(error);
      // What a newer version left half done, or needs a file in use, can't be
      // shown whole here.
      if (
        kind === 'permission-lost' ||
        kind === 'schema-too-new' ||
        isLocked(cause)
      ) {
        throw error;
      }
      console.error('A pending change is still waiting to finish', error);
      const files = new LayeredFiles(new Map(), stored);
      // One that is damaged, and can't be set aside yet, has nothing to show.
      const change = await ifReadable(stored.get<PendingChange>(PENDING_FILE));
      if (change) await ifReadable(applyChange(files, change));
      return files;
    }
  }

  // Status (spec 009 FR-006-009/FR-017, spec 014 FR-002)

  /** Reports a lost permission instead of failing on it. */
  async status(): Promise<StorageStatus> {
    const handle = await this.#rememberedFolder();
    // No folder yet is not an error: it is asked for on the first save
    // (spec 009 User Story 2, Acceptance Scenario 4).
    const permission = handle
      ? await handle.queryPermission({ mode: 'readwrite' })
      : 'granted';
    // An operation may be refused while the query still says yes.
    const granted = permission === 'granted' && !this.#permissionLost;
    return {
      kind: 'file-system',
      folderName: handle?.name,
      permission: granted ? 'granted' : 'needs-reconfirmation',
      unsavedChanges: this.#hasUnsavedChanges(),
      unreadableFiles: [...this.#unreadable],
    };
  }

  /** Asks for access again, or for a folder if there is none. */
  async reconnect(): Promise<void> {
    const handle = await this.#rememberedFolder();
    if (handle) {
      const permission = await handle.requestPermission({ mode: 'readwrite' });
      if (permission !== 'granted') throw permissionLost();
      this.#use(handle);
      this.#permissionVerified = true;
      this.#permissionLost = false; // Losing it again is news again.
      this.#announceStatus();
      if (!this.#hasUnsavedChanges()) return;
    }
    // Writing is what asks for a folder and empties the queue.
    await this.#write((stored) => {
      if (!stored) throw new StorageError('No folder was chosen.');
      return Promise.resolve();
    });
  }

  onStatusChange(listener: () => void): () => void {
    this.#statusListeners.add(listener);
    return () => this.#statusListeners.delete(listener);
  }

  /** The schema version alone is nothing the user would miss. */
  #hasUnsavedChanges(): boolean {
    return [...this.#queue.keys()].some((path) => path !== META_FILE);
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

/** A damaged file has nothing to compare: writing over it keeps a copy. */
async function checkIfReadable<T>(
  read: Promise<T | undefined>,
  check: (found: T | undefined) => void,
): Promise<void> {
  let found: T | undefined;
  try {
    found = await read;
  } catch (error) {
    if (isUnreadable(error)) return;
    throw error;
  }
  check(found);
}

/** Empty if there is none yet, `undefined` if it is damaged. */
function ifReadableCatalogue(
  files: DataFiles,
): Promise<Exercise[] | undefined> {
  return ifReadable(
    files.get<Exercise[]>(EXERCISES_FILE).then((found) => found ?? []),
  );
}

/** True for a damaged journal too: it needs attention all the same. */
async function hasPendingChange(files: DataFiles): Promise<boolean> {
  try {
    return (await files.get(PENDING_FILE)) !== undefined;
  } catch (error) {
    if (isUnreadable(error)) return true;
    throw error;
  }
}

/** Rejects before anything is written if `change` could never be finished,
 * which would leave it half done for good. */
async function checkTargets(
  stored: StoredFiles,
  change: PendingChange,
): Promise<void> {
  const changes: FileChanges = new Map();
  await applyChange(new LayeredFiles(changes, stored), change);
  for (const path of changes.keys()) await stored.checkWritable(path);
}

/** Damaged content, or a name the platform will never accept. */
function isPermanent(error: unknown): boolean {
  const cause = error instanceof StorageError ? error.cause : error;
  if (isLocked(cause)) return false;
  if (isUnreadable(error)) return true;
  return (
    cause instanceof TypeError ||
    (cause instanceof DOMException && cause.name === 'TypeMismatchError')
  );
}

function permissionLost(): StorageError {
  return new StorageError(
    'File System Access permission was lost or revoked for this directory.',
    undefined,
    'permission-lost',
  );
}
