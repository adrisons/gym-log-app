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
  assertDraftLoggable,
  assertDraftUnchanged,
  assertSessionUnchanged,
} from '../application/stored-changes';
import { settleImportedCategories } from '../application/catalogue/categories';
import {
  migrateExerciseCatalogue,
  migrateExerciseCatalogueLoadType,
  migrateSessionsBandLoad,
  migrateDraftBandLoad,
} from '../application/schema-migration';
import {
  GymLogDatabase,
  DRAFT_ROW_KEY,
  SETTINGS_ROW_KEY,
  SCHEMA_VERSION_ROW_KEY,
} from './indexed-db/schema';
import { CURRENT_SCHEMA_VERSION, decideSchemaAction } from './schema-version';
import {
  absorbExercise,
  pruneExercise,
  referencesExercise,
  repointExercise,
  withRepointedContent,
} from '../application/logging/exercise-references';

/**
 * Durable `StoragePort` implementation backed by IndexedDB via Dexie
 * (ADR-0002; spec 003 FR-001). Selected by the composition root
 * (`src/presentation/main.tsx`) wherever the File System Access API is
 * unavailable — notably iOS Safari (spec 003 FR-004).
 *
 * Cascade methods (`mergeExercises`/`deleteExerciseCascade`) share the same
 * tree-walk logic `InMemoryStorageAdapter` already established
 * (spec 001/002), wrapped in a single Dexie `transaction('rw', ...)` for
 * atomicity (spec 003 FR-011, research.md §4) instead of hand-rolled
 * rollback — Dexie/IndexedDB transactions are atomic and isolated by the
 * platform itself.
 */
export class IndexedDbStorageAdapter implements StoragePort {
  readonly #db: GymLogDatabase;
  #schemaCheck: Promise<void> | undefined;

  constructor(db: GymLogDatabase = new GymLogDatabase()) {
    this.#db = db;
  }

  /**
   * FR-008/009/010: run once per adapter instance, before any other
   * storage operation. Cached as a promise so every public method can
   * `await` it cheaply without repeating the check. A failure is not
   * cached, so a retry can succeed (spec 014 FR-001).
   */
  #ensureSchemaChecked(): Promise<void> {
    this.#schemaCheck ??= this.#checkSchema().catch((error: unknown) => {
      this.#schemaCheck = undefined;
      throw error;
    });
    return this.#schemaCheck;
  }

  async #checkSchema(): Promise<void> {
    const stored = await this.#readSchemaVersionRaw();
    const action = decideSchemaAction(stored, CURRENT_SCHEMA_VERSION);
    if (action === 'refuse') {
      throw new StorageError(
        `Stored schema version ${String(stored)} is newer than this app understands (current: ${String(CURRENT_SCHEMA_VERSION)}). Update the app before continuing — nothing has been written.`,
        undefined,
        'schema-too-new',
      );
    }
    if (action === 'migrate' && stored < 2) {
      // v1 -> v2 (ADR-0006): every stored Exercise gains
      // defaultVolumeKind/trackEffort. Additive with safe defaults
      // (reps / effort not tracked) — no other stored shape changes, so
      // this is the whole v2 migration. Gated on `stored < 2` rather than
      // just `action === 'migrate'` — a v2 record upgrading straight to
      // v3 already has these fields, and running this unconditionally on
      // every future version bump would keep re-rewriting every Exercise
      // for a backfill it no longer needs.
      await this.#migrateExerciseTemplateDefaults();
    }
    if (action === 'migrate' && stored < 5) {
      // v4 -> v5 (ADR-0016): removes the `band` Load kind and its label
      // catalogue. Every stored Session's Set.load with kind 'band' is
      // rewritten to freeText (preserving the label), and the bandLabels
      // table is simply never read/written again — no explicit table drop
      // needed.
      await this.#migrateSessionBandLoads();
      // Same v4 -> v5 step, for the two other places a `band` Load kind
      // could still be sitting in storage: an Exercise catalogue
      // template's own `defaultLoadType`, and the one in-progress
      // LoggingDraft.
      await this.#migrateExerciseDefaultLoadTypes();
      await this.#migrateDraftBandLoad();
    }
    // v2 -> v3 (ADR-0008): Block.rounds was optional, and its absence in
    // every already-stored Session was itself valid v3 data — no stored
    // shape changes, so this step never had a backfill of its own to run.
    // v3 -> v4 (ADR-0013): removes `rounds` again (redundant with each
    // exercise entry's own set count). Still no backfill: a v3 record's
    // leftover `rounds` key is inert data `Block`'s own type no longer
    // declares — nothing reads it, and nothing needs to strip it either,
    // the same "additive/removal needs no data rewrite" reasoning v2 -> v3
    // itself already relied on. `docs/requirements.md` §6 still requires
    // the version bump itself for any change to a canonical persisted
    // shape, even one with no backfill of its own.
    // v5 -> v6 (ADR-0018): `Session.name` is optional — same reasoning, no
    // backfill: an absent name is valid (unnamed).
    if (action === 'migrate' || stored === 0) {
      // `stored === 0` (the never-initialized sentinel, itself decided
      // as 'open' since there is nothing to migrate) still needs this
      // same write: FR-007a requires the adapter to adopt
      // CURRENT_SCHEMA_VERSION on its first real write, not leave the
      // sentinel in place forever.
      await this.setSchemaVersion(CURRENT_SCHEMA_VERSION);
    }
    // action === 'open' with stored already at CURRENT_SCHEMA_VERSION:
    // nothing to do. The 'refuse' case above already returned by
    // throwing, so every other caller of #ensureSchemaChecked may
    // proceed.
  }

  async #readSchemaVersionRaw(): Promise<number> {
    const row = await this.#db.meta.get(SCHEMA_VERSION_ROW_KEY);
    return row?.value ?? 0;
  }

  /** ADR-0006's v1->v2 migration: see the call site's comment. Delegates to
   * the shared `migrateExerciseCatalogue` (spec 006 research.md §3) rather
   * than its own copy of the backfill logic. */
  async #migrateExerciseTemplateDefaults(): Promise<void> {
    const exercises = await this.#db.exercises.toArray();
    await this.#run(() =>
      this.#db.exercises.bulkPut(migrateExerciseCatalogue(exercises, 1)),
    );
  }

  /** ADR-0016's v4->v5 migration: see the call site's comment. */
  async #migrateSessionBandLoads(): Promise<void> {
    const sessions = await this.#db.sessions.toArray();
    await this.#run(() =>
      this.#db.sessions.bulkPut(migrateSessionsBandLoad(sessions, 4)),
    );
  }

  /** ADR-0016's v4->v5 migration, `Exercise.defaultLoadType`'s own
   * `band` -> `freeText` backfill: see the call site's comment. */
  async #migrateExerciseDefaultLoadTypes(): Promise<void> {
    const exercises = await this.#db.exercises.toArray();
    await this.#run(() =>
      this.#db.exercises.bulkPut(
        migrateExerciseCatalogueLoadType(exercises, 4),
      ),
    );
  }

  /** ADR-0016's v4->v5 migration, the in-progress LoggingDraft's own
   * `band` -> `freeText` backfill: see the call site's comment. */
  async #migrateDraftBandLoad(): Promise<void> {
    const row = await this.#db.draft.get(DRAFT_ROW_KEY);
    if (!row) return;
    await this.#run(() =>
      this.#db.draft.put({
        key: DRAFT_ROW_KEY,
        value: migrateDraftBandLoad(row.value),
      }),
    );
  }

  // Sessions

  async saveSession(
    session: Session,
    replacing?: Session | null,
  ): Promise<void> {
    await this.#ensureSchemaChecked();
    await this.#run(() =>
      this.#db.transaction('rw', this.#db.sessions, async () => {
        if (replacing !== undefined) {
          assertSessionUnchanged(
            await this.#db.sessions.get(session.id),
            session,
            replacing,
          );
        }
        await this.#db.sessions.put(session);
      }),
    );
  }

  async getSession(id: SessionId): Promise<Session | undefined> {
    await this.#ensureSchemaChecked();
    return this.#db.sessions.get(id);
  }

  async listSessions(range: DateRange): Promise<Session[]> {
    await this.#ensureSchemaChecked();
    const from = Date.parse(range.from);
    const to = Date.parse(range.to);
    const all = await this.#db.sessions.toArray();
    return all.filter((s) => {
      const dateTime = Date.parse(s.dateTime);
      return dateTime >= from && dateTime <= to;
    });
  }

  async deleteSession(id: SessionId): Promise<void> {
    await this.#ensureSchemaChecked();
    await this.#run(() => this.#db.sessions.delete(id));
  }

  async deleteSessionsBefore(cutoff: string): Promise<number> {
    await this.#ensureSchemaChecked();
    const cutoffInstant = Date.parse(cutoff);
    // No Dexie index on `dateTime` (the `sessions` store is keyed by `id`
    // alone, same as `listSessions`'s own full-scan-plus-JS-filter above)
    // — matching that existing read's approach rather than adding a new
    // Dexie schema version just for this one query.
    return this.#run(() =>
      this.#db.transaction('rw', this.#db.sessions, async () => {
        const all = await this.#db.sessions.toArray();
        const matchIds = all
          .filter((s) => Date.parse(s.dateTime) < cutoffInstant)
          .map((s) => s.id);
        if (matchIds.length > 0) {
          await this.#db.sessions.bulkDelete(matchIds);
        }
        return matchIds.length;
      }),
    );
  }

  // Exercise catalogue

  async saveExercise(exercise: Exercise): Promise<void> {
    await this.#ensureSchemaChecked();
    await this.#run(() => this.#db.exercises.put(exercise));
  }

  async getExercise(id: ExerciseId): Promise<Exercise | undefined> {
    await this.#ensureSchemaChecked();
    return this.#db.exercises.get(id);
  }

  async listExercises(): Promise<Exercise[]> {
    await this.#ensureSchemaChecked();
    return this.#db.exercises.toArray();
  }

  async changeExercises(
    change: (catalogue: Exercise[]) => Exercise[],
  ): Promise<Exercise[]> {
    await this.#ensureSchemaChecked();
    return this.#run(() =>
      this.#db.transaction('rw', this.#db.exercises, async () => {
        const changed = change(await this.#db.exercises.toArray());
        await this.#db.exercises.bulkPut(changed);
        return changed;
      }),
    );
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
    await this.#ensureSchemaChecked();
    if (survivorId === loserId) {
      throw new StorageError(
        'mergeExercises: survivorId and loserId must be distinct.',
      );
    }
    await this.#run(() =>
      this.#db.transaction(
        'rw',
        [this.#db.exercises, this.#db.sessions, this.#db.draft],
        async () => {
          const survivor = await this.#db.exercises.get(survivorId);
          const loser = await this.#db.exercises.get(loserId);
          if (!survivor || !loser) {
            throw new StorageError(
              'mergeExercises: both survivorId and loserId must resolve to an existing Exercise.',
            );
          }

          await this.#db.exercises.put(absorbExercise(survivor, loser));
          await this.#db.exercises.delete(loserId);

          const sessions = await this.#db.sessions.toArray();
          for (const session of sessions) {
            await this.#db.sessions.put(
              repointExercise(session, loserId, survivorId),
            );
          }

          const draftRow = await this.#db.draft.get(DRAFT_ROW_KEY);
          if (draftRow && referencesExercise(draftRow.value, loserId)) {
            await this.#db.draft.put({
              key: DRAFT_ROW_KEY,
              value: repointExercise(draftRow.value, loserId, survivorId),
            });
          }
        },
      ),
    );
  }

  async deleteExerciseCascade(id: ExerciseId): Promise<void> {
    await this.#ensureSchemaChecked();
    await this.#run(() =>
      this.#db.transaction(
        'rw',
        [this.#db.exercises, this.#db.sessions, this.#db.draft],
        async () => {
          const exists = await this.#db.exercises.get(id);
          if (!exists) {
            throw new StorageError(
              'deleteExerciseCascade: id must resolve to an existing Exercise.',
            );
          }
          await this.#db.exercises.delete(id);

          const sessions = await this.#db.sessions.toArray();
          for (const session of sessions) {
            await this.#db.sessions.put(pruneExercise(session, id));
          }

          const draftRow = await this.#db.draft.get(DRAFT_ROW_KEY);
          if (draftRow && referencesExercise(draftRow.value, id)) {
            await this.#db.draft.put({
              key: DRAFT_ROW_KEY,
              value: pruneExercise(draftRow.value, id),
            });
          }
        },
      ),
    );
  }

  // The logging draft

  async saveDraft(
    draft: LoggingDraft,
    replacing?: DraftVersion | null,
  ): Promise<void> {
    await this.#ensureSchemaChecked();
    await this.#run(() =>
      this.#db.transaction('rw', this.#db.draft, async () => {
        if (replacing !== undefined) {
          assertDraftUnchanged(await this.#storedDraft(), draft, replacing);
        }
        await this.#db.draft.put({ key: DRAFT_ROW_KEY, value: draft });
      }),
    );
  }

  async #storedDraft(): Promise<LoggingDraft | undefined> {
    return (await this.#db.draft.get(DRAFT_ROW_KEY))?.value;
  }

  async getDraft(): Promise<LoggingDraft | undefined> {
    await this.#ensureSchemaChecked();
    const row = await this.#db.draft.get(DRAFT_ROW_KEY);
    return row?.value;
  }

  async discardDraft(replacing?: DraftVersion | null): Promise<void> {
    await this.#ensureSchemaChecked();
    await this.#run(() =>
      this.#db.transaction('rw', this.#db.draft, async () => {
        if (replacing !== undefined) {
          assertDraftUnchanged(await this.#storedDraft(), undefined, replacing);
        }
        await this.#db.draft.delete(DRAFT_ROW_KEY);
      }),
    );
  }

  async logDraft(
    session: Session,
    replacing?: DraftVersion | null,
  ): Promise<void> {
    await this.#ensureSchemaChecked();
    await this.#run(() =>
      this.#db.transaction(
        'rw',
        [this.#db.sessions, this.#db.draft],
        async () => {
          if (replacing !== undefined) {
            assertDraftLoggable(await this.#storedDraft(), replacing);
          }
          await this.#db.sessions.put(session);
          await this.#db.draft.delete(DRAFT_ROW_KEY);
        },
      ),
    );
  }

  // Schema version

  async getSchemaVersion(): Promise<number> {
    return this.#readSchemaVersionRaw();
  }

  async setSchemaVersion(version: number): Promise<void> {
    await this.#run(() =>
      this.#db.meta.put({ key: SCHEMA_VERSION_ROW_KEY, value: version }),
    );
  }

  // Settings (spec 006 FR-001/002)

  async getSettings(): Promise<Settings | undefined> {
    await this.#ensureSchemaChecked();
    const row = await this.#db.settings.get(SETTINGS_ROW_KEY);
    return row?.value;
  }

  async saveSettings(settings: Settings): Promise<void> {
    await this.#ensureSchemaChecked();
    await this.#run(() =>
      this.#db.settings.put({ key: SETTINGS_ROW_KEY, value: settings }),
    );
  }

  // Storage status (spec 009 FR-006-009/FR-017) — this adapter is always
  // IndexedDB (ADR-0002); there is no folder or permission to report.

  async getStorageStatus(): Promise<StorageStatus> {
    return { kind: 'indexed-db' };
  }

  async reconfirmFileSystemAccess(): Promise<void> {
    // No-op — nothing to reconfirm on this adapter.
  }

  onStorageStatusChange(): () => void {
    return () => undefined; // This adapter's status never changes.
  }

  // Bulk atomic write (spec 006 FR-011/FR-015-016)

  async importBulk(imported: BulkImportInput): Promise<void> {
    await this.#ensureSchemaChecked();
    await this.#run(() =>
      this.#db.transaction(
        'rw',
        [
          this.#db.sessions,
          this.#db.exercises,
          this.#db.draft,
          this.#db.settings,
          this.#db.meta,
        ],
        async () => {
          const replaced = imported.replacedExercises ?? [];
          const input =
            replaced.length > 0
              ? withRepointedContent(imported, {
                  sessions: await this.#db.sessions.toArray(),
                  draft: (await this.#db.draft.get(DRAFT_ROW_KEY))?.value,
                })
              : imported;
          await this.#db.exercises.bulkDelete(replaced.map(({ from }) => from));
          if (input.exercises.length > 0) {
            await this.#db.exercises.bulkPut(
              settleImportedCategories(
                input.exercises,
                await this.#db.exercises.toArray(),
              ),
            );
          }
          if (input.sessions.length > 0) {
            await this.#db.sessions.bulkPut(input.sessions);
          }
          if (input.settings !== undefined) {
            await this.#db.settings.put({
              key: SETTINGS_ROW_KEY,
              value: input.settings,
            });
          }
          if (input.loggingDraft !== undefined) {
            await this.#db.draft.put({
              key: DRAFT_ROW_KEY,
              value: input.loggingDraft,
            });
          }
          await this.#db.meta.put({
            key: SCHEMA_VERSION_ROW_KEY,
            value: input.schemaVersion,
          });
        },
      ),
    );
  }

  async resetToFreshInstall(seedExercises: Exercise[]): Promise<void> {
    await this.#ensureSchemaChecked();
    await this.#run(() =>
      this.#db.transaction(
        'rw',
        [
          this.#db.sessions,
          this.#db.exercises,
          this.#db.draft,
          this.#db.settings,
          this.#db.meta,
        ],
        async () => {
          await this.#db.sessions.clear();
          await this.#db.exercises.clear();
          await this.#db.exercises.bulkPut(seedExercises);
          await this.#db.draft.delete(DRAFT_ROW_KEY);
          await this.#db.settings.delete(SETTINGS_ROW_KEY);
          await this.#db.meta.put({
            key: SCHEMA_VERSION_ROW_KEY,
            value: CURRENT_SCHEMA_VERSION,
          });
        },
      ),
    );
  }

  /** Wraps every write in `StorageError`, classifying quota failures (FR-012/FR-012a). */
  async #run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof StorageError) throw error;
      const isQuotaExceeded =
        error instanceof DOMException && error.name === 'QuotaExceededError';
      throw new StorageError(
        isQuotaExceeded
          ? 'There is no space left on this device. Free some up and try again.'
          : 'IndexedDB storage operation failed.',
        error,
        isQuotaExceeded ? 'quota-exceeded' : undefined,
      );
    }
  }
}
