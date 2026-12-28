/**
 * A `StoragePort` that remembers the sessions already read, in front of the
 * adapter that really stores them (ADR-0032). Every screen that lists
 * sessions reads all of them; this makes only the first one pay for it.
 *
 * Only `listSessions` is answered from memory. Opening one session always
 * reads storage, so an edit never starts from a remembered copy.
 *
 * The copy is dropped whenever it might be wrong; a wrong "maybe" costs one
 * read, a wrong "surely not" would show stale training data.
 */
import type {
  BulkImportInput,
  DateRange,
  DraftVersion,
  LoggingDraft,
  StoragePort,
} from '../application/ports/storage-port';
import type { Settings } from '../application/ports/settings';
import type { StorageStatus } from '../application/ports/storage-status';
import type { Exercise } from '../domain/exercise';
import type { ExerciseId, SessionId } from '../domain/ids';
import type { Session } from '../domain/session';

type SessionMap = Map<SessionId, Session>;

const EVERY_SESSION: DateRange = {
  from: '0000-01-01T00:00:00.000Z',
  to: '9999-12-31T23:59:59.999Z',
};

export class SessionCacheStorage implements StoragePort {
  readonly #inner: StoragePort;
  readonly #onWrite: () => void;
  #sessions: SessionMap | undefined;
  #loading: Promise<SessionMap> | undefined;
  /** Changes whenever a read in progress may no longer be trusted. */
  #generation = 0;
  #pendingWrites = 0;
  #writesOverlapped = false;

  /** `onWrite` runs after each write that may have changed a session. */
  constructor(inner: StoragePort, onWrite: () => void = () => undefined) {
    this.#inner = inner;
    this.#onWrite = onWrite;
  }

  /** Drops the copy: something outside this instance may have changed it. */
  forgetSessions(): void {
    this.#generation += 1;
    this.#sessions = undefined;
    this.#loading = undefined;
  }

  // Sessions

  async listSessions(range: DateRange): Promise<Session[]> {
    const sessions = this.#sessions ?? (await this.#load());
    const from = Date.parse(range.from);
    const to = Date.parse(range.to);
    return [...sessions.values()].filter((session) => {
      const dateTime = Date.parse(session.dateTime);
      return dateTime >= from && dateTime <= to;
    });
  }

  /** Callers that arrive during a read share it. */
  #load(): Promise<SessionMap> {
    if (this.#loading) return this.#loading;
    const loading = this.#read().finally(() => {
      if (this.#loading === loading) this.#loading = undefined;
    });
    this.#loading = loading;
    return loading;
  }

  async #read(): Promise<SessionMap> {
    const generation = this.#generation;
    // Asked before reading: with no folder chosen, any later write can choose
    // one that already holds sessions, so nothing read now can be kept.
    const status = await this.#inner.getStorageStatus();
    const settled =
      status.kind !== 'file-system' || status.folderName !== undefined;
    const list = await this.#inner.listSessions(EVERY_SESSION);
    const sessions = new Map(list.map((session) => [session.id, session]));
    if (settled && generation === this.#generation) this.#sessions = sessions;
    return sessions;
  }

  /**
   * Runs a write. `patch` applies the same change to the copy; without one,
   * or when the outcome isn't certain (the write failed, or overlapped
   * another), the copy is dropped.
   */
  async #write<T>(
    operation: () => Promise<T>,
    patch?: (sessions: SessionMap) => void,
  ): Promise<T> {
    if (this.#pendingWrites > 0) this.#writesOverlapped = true;
    this.#pendingWrites += 1;
    // A read already in progress may miss this write.
    this.#generation += 1;
    this.#loading = undefined;
    let written = false;
    try {
      const result = await operation();
      written = true;
      return result;
    } finally {
      this.#pendingWrites -= 1;
      this.#generation += 1;
      this.#loading = undefined;
      if (written && patch && this.#sessions && !this.#writesOverlapped) {
        patch(this.#sessions);
      } else {
        this.#sessions = undefined;
      }
      if (this.#pendingWrites === 0) this.#writesOverlapped = false;
      this.#onWrite();
    }
  }

  getSession(id: SessionId): Promise<Session | undefined> {
    return this.#inner.getSession(id);
  }

  saveSession(session: Session, replacing?: Session | null): Promise<void> {
    return this.#write(
      () => this.#inner.saveSession(session, replacing),
      (sessions) => sessions.set(session.id, session),
    );
  }

  logDraft(session: Session, replacing?: DraftVersion | null): Promise<void> {
    return this.#write(
      () => this.#inner.logDraft(session, replacing),
      (sessions) => sessions.set(session.id, session),
    );
  }

  deleteSession(id: SessionId): Promise<void> {
    return this.#write(
      () => this.#inner.deleteSession(id),
      (sessions) => sessions.delete(id),
    );
  }

  deleteSessionsBefore(cutoff: string): Promise<number> {
    return this.#write(() => this.#inner.deleteSessionsBefore(cutoff));
  }

  mergeExercises(survivorId: ExerciseId, loserId: ExerciseId): Promise<void> {
    return this.#write(() => this.#inner.mergeExercises(survivorId, loserId));
  }

  deleteExerciseCascade(id: ExerciseId): Promise<void> {
    return this.#write(() => this.#inner.deleteExerciseCascade(id));
  }

  importBulk(input: BulkImportInput): Promise<void> {
    return this.#write(() => this.#inner.importBulk(input));
  }

  resetToFreshInstall(seedExercises: Exercise[]): Promise<void> {
    return this.#write(() => this.#inner.resetToFreshInstall(seedExercises));
  }

  // Everything below leaves sessions alone.

  saveExercise(exercise: Exercise): Promise<void> {
    return this.#inner.saveExercise(exercise);
  }

  getExercise(id: ExerciseId): Promise<Exercise | undefined> {
    return this.#inner.getExercise(id);
  }

  listExercises(): Promise<Exercise[]> {
    return this.#inner.listExercises();
  }

  seedCatalogue(samples: Exercise[]): Promise<void> {
    return this.#inner.seedCatalogue(samples);
  }

  changeExercises(
    change: (catalogue: Exercise[]) => Exercise[],
  ): Promise<Exercise[]> {
    return this.#inner.changeExercises(change);
  }

  saveDraft(
    draft: LoggingDraft,
    replacing?: DraftVersion | null,
  ): Promise<void> {
    return this.#inner.saveDraft(draft, replacing);
  }

  getDraft(): Promise<LoggingDraft | undefined> {
    return this.#inner.getDraft();
  }

  discardDraft(replacing?: DraftVersion | null): Promise<void> {
    return this.#inner.discardDraft(replacing);
  }

  getSchemaVersion(): Promise<number> {
    return this.#inner.getSchemaVersion();
  }

  setSchemaVersion(version: number): Promise<void> {
    return this.#inner.setSchemaVersion(version);
  }

  getSettings(): Promise<Settings | undefined> {
    return this.#inner.getSettings();
  }

  saveSettings(settings: Settings): Promise<void> {
    return this.#inner.saveSettings(settings);
  }

  getStorageStatus(): Promise<StorageStatus> {
    return this.#inner.getStorageStatus();
  }

  /** The folder just opened may hold other sessions. */
  reconfirmFileSystemAccess(): Promise<void> {
    return this.#write(() => this.#inner.reconfirmFileSystemAccess());
  }

  onStorageStatusChange(listener: () => void): () => void {
    return this.#inner.onStorageStatusChange(listener);
  }
}

/**
 * The cache as the app uses it: it also forgets when another tab writes, and
 * when the app returns to the foreground or regains focus, since other
 * programs, or a tab still running an older version, can change the data
 * meanwhile.
 */
export function withSessionCache(inner: StoragePort): StoragePort {
  const channel =
    'BroadcastChannel' in window
      ? new BroadcastChannel('gym-log:sessions-changed')
      : undefined;
  const cache = new SessionCacheStorage(inner, () =>
    channel?.postMessage(null),
  );
  channel?.addEventListener('message', () => cache.forgetSessions());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') cache.forgetSessions();
  });
  window.addEventListener('focus', () => cache.forgetSessions());
  return cache;
}
