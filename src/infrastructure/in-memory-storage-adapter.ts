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
import { StorageError } from '../application/errors';
import {
  absorbExercise,
  pruneExercise,
  referencesExercise,
  repointExercise,
  withoutReplaced,
  withRepointedContent,
} from '../application/logging/exercise-references';
import {
  assertDraftLoggable,
  assertDraftUnchanged,
  assertSessionUnchanged,
} from '../application/stored-changes';
import { settleImportedCategories } from '../application/catalogue/categories';
import { CURRENT_SCHEMA_VERSION } from './schema-version';

/**
 * In-memory implementation of `StoragePort` (spec 000 FR-014; spec 002
 * FR-027; ADR-0002's third implementation, alongside the two real
 * adapters). `Map`-backed, fully deterministic, no browser storage API
 * involved.
 *
 * NOT DURABLE (research.md §1, spec 001): data lives only in this
 * instance's memory and is lost on reload/close. This is a deliberate,
 * documented scope boundary — spec 001 builds and tests the logging
 * feature's application/presentation layers against this adapter, but
 * does not implement `IndexedDbStorageAdapter`/`FileSystemStorageAdapter`
 * (`docs/agent-brief.md` Phase 2). The composition root
 * (`src/presentation/main.tsx`) wires this adapter today; swapping in a
 * real, feature-detected adapter later is the only change that follow-up
 * work needs to make there (research.md §6) — everything above the port
 * is unaffected either way.
 *
 * Lives in `infrastructure/`, not `test/support/`, because
 * `src/presentation/main.tsx` (the composition root) needs a real,
 * in-`src/`-layer `StoragePort` implementation to wire — `src/` must never
 * import from `test/`. `test/support/in-memory-storage.ts` re-exports this
 * same class under its historical test-facing name (`InMemoryStorage`) so
 * every existing test keeps working unchanged; this file is the one
 * canonical implementation.
 */
export class InMemoryStorageAdapter implements StoragePort {
  #sessions = new Map<SessionId, Session>();
  #exercises = new Map<ExerciseId, Exercise>();
  #draft: LoggingDraft | undefined;
  #settings: Settings | undefined;
  #schemaVersion = 0;

  async saveSession(
    session: Session,
    replacing?: Session | null,
  ): Promise<void> {
    if (replacing !== undefined) {
      assertSessionUnchanged(
        this.#sessions.get(session.id),
        session,
        replacing,
      );
    }
    this.#sessions.set(session.id, session);
  }

  async getSession(id: SessionId): Promise<Session | undefined> {
    return this.#sessions.get(id);
  }

  async listSessions(range: DateRange): Promise<Session[]> {
    // Compare parsed instants, not raw ISO 8601 strings: two equivalent
    // timestamps with different offsets (e.g. "20:00+02:00" vs a "Z"
    // bound) don't compare correctly as strings, which could wrongly
    // exclude an in-range session.
    const from = Date.parse(range.from);
    const to = Date.parse(range.to);
    return [...this.#sessions.values()].filter((s) => {
      const dateTime = Date.parse(s.dateTime);
      return dateTime >= from && dateTime <= to;
    });
  }

  async deleteSession(id: SessionId): Promise<void> {
    this.#sessions.delete(id);
  }

  async deleteSessionsBefore(cutoff: string): Promise<number> {
    const cutoffInstant = Date.parse(cutoff);
    let removed = 0;
    for (const [id, session] of this.#sessions) {
      if (Date.parse(session.dateTime) < cutoffInstant) {
        this.#sessions.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  async saveExercise(exercise: Exercise): Promise<void> {
    this.#exercises.set(exercise.id, exercise);
  }

  async getExercise(id: ExerciseId): Promise<Exercise | undefined> {
    return this.#exercises.get(id);
  }

  async listExercises(): Promise<Exercise[]> {
    return [...this.#exercises.values()];
  }

  async changeExercises(
    change: (catalogue: Exercise[]) => Exercise[],
  ): Promise<Exercise[]> {
    const changed = change(structuredClone([...this.#exercises.values()]));
    for (const exercise of changed) this.#exercises.set(exercise.id, exercise);
    return changed;
  }

  async seedCatalogue(samples: Exercise[]): Promise<void> {
    await this.changeExercises((catalogue) =>
      catalogue.length > 0 ? [] : samples,
    );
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
    const survivor = this.#exercises.get(survivorId);
    const loser = this.#exercises.get(loserId);
    if (!survivor || !loser) {
      throw new StorageError(
        'mergeExercises: both survivorId and loserId must resolve to an existing Exercise.',
      );
    }

    // Exercise-local half: keep the survivor, alias the loser's name.
    this.#exercises.set(survivorId, absorbExercise(survivor, loser));
    this.#exercises.delete(loserId);

    // Cross-session half: reassign every Set reference (via its Exercise
    // entry) that pointed at the loser to the survivor.
    for (const [sessionId, session] of this.#sessions) {
      this.#sessions.set(
        sessionId,
        repointExercise(session, loserId, survivorId),
      );
    }

    // Repoint/remove a matching reference in the pending draft, if any.
    if (this.#draft && referencesExercise(this.#draft, loserId)) {
      this.#draft = repointExercise(this.#draft, loserId, survivorId);
    }
  }

  async deleteExerciseCascade(id: ExerciseId): Promise<void> {
    if (!this.#exercises.has(id)) {
      throw new StorageError(
        'deleteExerciseCascade: id must resolve to an existing Exercise.',
      );
    }
    this.#exercises.delete(id);

    for (const [sessionId, session] of this.#sessions) {
      this.#sessions.set(sessionId, pruneExercise(session, id));
    }

    // Prune a matching reference in the pending draft, if any.
    if (this.#draft && referencesExercise(this.#draft, id)) {
      this.#draft = pruneExercise(this.#draft, id);
    }
  }

  async saveDraft(
    draft: LoggingDraft,
    replacing?: DraftVersion | null,
  ): Promise<void> {
    if (replacing !== undefined) {
      assertDraftUnchanged(this.#draft, draft, replacing);
    }
    this.#draft = draft;
  }

  async getDraft(): Promise<LoggingDraft | undefined> {
    return this.#draft;
  }

  async discardDraft(replacing?: DraftVersion | null): Promise<void> {
    if (replacing !== undefined) {
      assertDraftUnchanged(this.#draft, undefined, replacing);
    }
    this.#draft = undefined;
  }

  async logDraft(
    session: Session,
    replacing?: DraftVersion | null,
  ): Promise<void> {
    if (replacing !== undefined) {
      assertDraftLoggable(this.#draft, replacing);
    }
    this.#sessions.set(session.id, session);
    this.#draft = undefined;
  }

  async getSchemaVersion(): Promise<number> {
    return this.#schemaVersion;
  }

  async setSchemaVersion(version: number): Promise<void> {
    this.#schemaVersion = version;
  }

  async getSettings(): Promise<Settings | undefined> {
    return this.#settings;
  }

  async saveSettings(settings: Settings): Promise<void> {
    this.#settings = settings;
  }

  // Storage status (spec 009 FR-006-009/FR-017) — test-only fake
  // (ADR-0002), never observed by a real user; mirrors the IndexedDB
  // shape rather than inventing a third user-facing `kind`.

  async getStorageStatus(): Promise<StorageStatus> {
    return { kind: 'indexed-db' };
  }

  async reconfirmFileSystemAccess(): Promise<void> {
    // No-op — nothing to reconfirm on this adapter.
  }

  /** This adapter's status never changes. */
  onStorageStatusChange: StoragePort['onStorageStatusChange'] = () => () =>
    undefined;

  /**
   * Trivially atomic: synchronous `Map`/field mutations inside one `async`
   * method body, no `await` between them, so nothing else can observe a
   * partial state (spec 006 research.md §2).
   */
  async importBulk(imported: BulkImportInput): Promise<void> {
    const input = withRepointedContent(imported, {
      sessions: [...this.#sessions.values()],
      draft: this.#draft,
    });
    const staying = withoutReplaced([...this.#exercises.values()], input);
    this.#exercises = new Map(staying.map((e) => [e.id, e]));
    for (const exercise of settleImportedCategories(input.exercises, staying)) {
      this.#exercises.set(exercise.id, exercise);
    }
    for (const session of input.sessions) {
      this.#sessions.set(session.id, session);
    }
    if (input.settings !== undefined) {
      this.#settings = input.settings;
    }
    if (input.loggingDraft !== undefined) {
      this.#draft = input.loggingDraft;
    }
    this.#schemaVersion = input.schemaVersion;
  }

  async resetToFreshInstall(seedExercises: Exercise[]): Promise<void> {
    this.#sessions.clear();
    this.#exercises.clear();
    for (const exercise of seedExercises) {
      this.#exercises.set(exercise.id, exercise);
    }
    this.#draft = undefined;
    this.#settings = undefined;
    this.#schemaVersion = CURRENT_SCHEMA_VERSION;
  }

  /** Test isolation: clears all state between tests. */
  reset(): void {
    this.#sessions.clear();
    this.#exercises.clear();
    this.#draft = undefined;
    this.#settings = undefined;
    this.#schemaVersion = 0;
  }
}
