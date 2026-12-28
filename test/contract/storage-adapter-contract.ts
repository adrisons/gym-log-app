/**
 * The shared `StoragePort` contract suite (spec 003
 * contracts/storage-adapters.md), run against both real adapters in real
 * browsers (spec 003 research.md §3 — jsdom has no IndexedDB/File System
 * Access implementation). Extends, rather than replaces, the vocabulary
 * spec 002 already established for the in-memory fake
 * (`test/unit/storage-port-fake.test.ts`).
 *
 * `runStorageAdapterContract` takes a `createStore` factory, called once
 * per scenario to produce a fresh, isolated persisted store (so scenarios
 * never see each other's data — `US4-1`'s "before any write" check in
 * particular would be meaningless on a store a prior scenario already
 * wrote to). Each scenario then calls the `makeAdapter` function that
 * factory returns as many times as it needs within its own `run` — every
 * call after the first simulates an app restart against the *same*
 * underlying store (spec 003 quickstart.md's "a fresh script context, not
 * just a re-render").
 *
 * Schema-version scope note: `CURRENT_SCHEMA_VERSION` is 4 — v1->v2
 * (ADR-0006: Exercise gained `defaultVolumeKind`/`trackEffort`) backfills
 * every pre-existing Exercise; v2->v3 (ADR-0008: Block gained `rounds`)
 * and v3->v4 (ADR-0013: `rounds` removed again) both need no backfill at
 * all — optional-field addition and removal round-trip through storage
 * with no rewrite either way (see `IndexedDbStorageAdapter#checkSchema`'s
 * own comment for the full reasoning). So only v1->v2 has a real
 * `decideSchemaAction` "migrate" transition to exercise
 * (`#migrateExerciseTemplateDefaults`, in both real adapters). It has no
 * scenario in *this* suite: `setSchemaVersion` is the only public,
 * schema-check-free way to seed a stale version, and every other
 * `StoragePort` write (including `saveExercise`) runs
 * `#ensureSchemaChecked` first — so a legacy-shaped record saved through
 * this harness would trigger the migrate transition (against whatever
 * already exists, empty here) *before* that same call's own write lands,
 * never producing a genuinely pre-migration stored record to migrate.
 * `decideSchemaAction` itself stays proven at the pure-function level,
 * `test/unit/infrastructure/schema-version.test.ts`, against synthetic
 * current/stored fixtures. This suite proves the three adapter-level
 * cases reachable through the public port: never-initialized, same,
 * newer.
 *
 * The actual migrations — seeding a genuinely pre-migration record below
 * the port and confirming it comes back correctly shaped with the stored
 * version bumped (now landing at v4, the current version) — are instead
 * covered directly against each real adapter's own underlying storage:
 * v1->v2 via `window.__runMigrationTest`, v2->v3 via
 * `window.__runV2ToV3MigrationTest`, v3->v4 via
 * `window.__runV3ToV4MigrationTest`, all in
 * `test/e2e/fixtures/storage-harness.ts`, called from
 * `test/e2e/indexed-db-adapter.contract.spec.ts` /
 * `test/e2e/file-system-adapter.contract.spec.ts`.
 */
import type {
  StoragePort,
  DateRange,
  BulkImportInput,
} from '../../src/application/ports/storage-port';
import type { LoggingDraft } from '../../src/application/ports/storage-port';
import type { Settings } from '../../src/application/ports/settings';
import type { Session } from '../../src/domain/session';
import type { Exercise } from '../../src/domain/exercise';
import type { SessionId, ExerciseId } from '../../src/domain/ids';
import { createSet } from '../../src/domain/set';
import { createLoad } from '../../src/domain/load';
import { createVolume } from '../../src/domain/volume';
import { StorageError } from '../../src/application/errors';
import { draftVersion } from '../../src/application/stored-changes';
import { CURRENT_SCHEMA_VERSION } from '../../src/infrastructure/schema-version';

export interface ContractFailure {
  scenario: string;
  error: string;
}

export interface ContractResult {
  passed: string[];
  failed: ContractFailure[];
}

type MakeAdapter = () => Promise<StoragePort>;

/**
 * Produces a fresh, isolated persisted store, returning a `MakeAdapter`
 * bound to it — every call the returned function makes points at that
 * same store, simulating a restart. `dispose` (if given) is called once
 * the scenario finishes, win or lose — e.g. closing an IndexedDB
 * connection opened for this scenario's own handle cache. Every scenario
 * gets its own store, so leaving `dispose` out accumulates one open
 * connection per scenario for the suite's lifetime; harnesses running
 * many scenarios in one page session (spec 003 research.md §3) should
 * always provide it.
 */
type StoreFactory = () => Promise<{
  makeAdapter: MakeAdapter;
  dispose?: () => void | Promise<void>;
}>;

interface Scenario {
  name: string;
  run: (makeAdapter: MakeAdapter) => Promise<void>;
}

export function makeExercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: 'ex-1' as ExerciseId,
    canonicalName: 'Back squat',
    aliases: [],
    defaultLoadType: 'weight',
    defaultVolumeKind: 'reps',
    trackEffort: false,
    unilateral: false,
    discipline: 'Strength',
    ...overrides,
  };
}

export function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'sess-1' as SessionId,
    dateTime: '2026-09-10T18:00:00.000Z',
    blocks: [],
    notes: '',
    ...overrides,
  };
}

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    defaultUnit: 'kg',
    quickIncrements: { durationSeconds: 5, distanceMetres: 5 },
    theme: 'dark',
    firstDayOfWeek: 'sunday',
    ...overrides,
  };
}

export function makeDraft(overrides: Partial<LoggingDraft> = {}): LoggingDraft {
  return {
    id: 'draft-1',
    dateTime: '2026-09-11T09:00:00.000Z',
    lastEditedAt: '2026-09-11T09:00:00.000Z',
    blocks: [],
    notes: '',
    ...overrides,
  };
}

export function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

const ALL_TIME: DateRange = { from: '2000-01-01', to: '2100-01-01' };

// Sessions (contracts/storage-adapters.md scenarios 1-3, US1)

const sessionScenarios: Scenario[] = [
  {
    name: 'US1-1: a saved Session with nested Block/ExerciseEntry/Set survives a restart',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const session = makeSession({
        blocks: [
          {
            type: 'circuit',
            exercises: [
              {
                exerciseId: 'ex-1' as ExerciseId,
                notes: '',
                sets: [
                  createSet({
                    volume: createVolume({ kind: 'reps', count: 5 }),
                    load: createLoad({
                      kind: 'weight',
                      value: 100,
                      unit: 'kg',
                    }),
                    setKind: 'working',
                    completed: true,
                  }),
                ],
              },
            ],
          },
        ],
      });
      await writer.saveSession(session);

      const reader = await makeAdapter();
      const loaded = await reader.getSession(session.id);
      assert(
        deepEqual(loaded, session),
        'getSession returns the session unchanged after restart',
      );
      const listed = await reader.listSessions(ALL_TIME);
      assert(
        listed.some((s) => deepEqual(s, session)),
        'listSessions includes the session after restart',
      );
    },
  },
  {
    name: 'US1-2: an added Exercise survives a restart',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const exercise = makeExercise();
      await writer.saveExercise(exercise);

      const reader = await makeAdapter();
      assert(
        deepEqual(await reader.getExercise(exercise.id), exercise),
        'getExercise returns the exercise unchanged after restart',
      );
      const listed = await reader.listExercises();
      assert(
        listed.some((e) => deepEqual(e, exercise)),
        'listExercises includes the exercise after restart',
      );
    },
  },
  {
    name: 'US1-4: deleteSession removes a session durably',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const session = makeSession({ id: 'sess-to-delete' as SessionId });
      await writer.saveSession(session);
      await writer.deleteSession(session.id);

      const reader = await makeAdapter();
      assert(
        (await reader.getSession(session.id)) === undefined,
        'getSession returns undefined for a deleted session after restart',
      );
    },
  },
];

// Retention cutoff (spec 010 contracts/storage-port-additions.md scenarios 1-5)

const retentionScenarios: Scenario[] = [
  {
    name: 'retention-1: deleteSessionsBefore removes only sessions strictly before the cutoff, durably',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const older = makeSession({
        id: 'sess-older' as SessionId,
        dateTime: '2026-01-01T12:00:00.000Z',
      });
      const newer = makeSession({
        id: 'sess-newer' as SessionId,
        dateTime: '2026-06-01T12:00:00.000Z',
      });
      await writer.saveSession(older);
      await writer.saveSession(newer);

      const removed = await writer.deleteSessionsBefore(
        '2026-03-01T00:00:00.000Z',
      );
      assert(
        removed === 1,
        `removed exactly the one older session, got ${removed}`,
      );

      const reader = await makeAdapter();
      assert(
        (await reader.getSession(older.id)) === undefined,
        'the older session is gone after restart',
      );
      assert(
        deepEqual(await reader.getSession(newer.id), newer),
        'the newer session survives unchanged after restart',
      );
    },
  },
  {
    name: 'retention-2: deleteSessionsBefore resolves to the exact removed count',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      await writer.saveSession(
        makeSession({
          id: 'sess-a' as SessionId,
          dateTime: '2026-01-01T00:00:00.000Z',
        }),
      );
      await writer.saveSession(
        makeSession({
          id: 'sess-b' as SessionId,
          dateTime: '2026-01-02T00:00:00.000Z',
        }),
      );
      await writer.saveSession(
        makeSession({
          id: 'sess-c' as SessionId,
          dateTime: '2026-06-01T00:00:00.000Z',
        }),
      );

      const removed = await writer.deleteSessionsBefore(
        '2026-03-01T00:00:00.000Z',
      );
      assert(removed === 2, `expected 2 removed, got ${removed}`);
    },
  },
  {
    name: 'retention-3: deleteSessionsBefore matching zero sessions resolves to 0 and changes nothing',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const session = makeSession({
        id: 'sess-future' as SessionId,
        dateTime: '2026-06-01T00:00:00.000Z',
      });
      await writer.saveSession(session);

      const removed = await writer.deleteSessionsBefore(
        '2020-01-01T00:00:00.000Z',
      );
      assert(removed === 0, `expected 0 removed, got ${removed}`);

      const reader = await makeAdapter();
      assert(
        deepEqual(await reader.getSession(session.id), session),
        'the session is untouched',
      );
    },
  },
  {
    name: 'retention-4: deleteSessionsBefore leaves the Exercise catalogue, Settings, and the pending logging draft completely unchanged',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const exercise = makeExercise();
      const settings = makeSettings();
      const draft = makeDraft();
      await writer.saveExercise(exercise);
      await writer.saveSettings(settings);
      await writer.saveDraft(draft);
      await writer.saveSession(
        makeSession({
          id: 'sess-old' as SessionId,
          dateTime: '2026-01-01T00:00:00.000Z',
        }),
      );

      await writer.deleteSessionsBefore('2026-06-01T00:00:00.000Z');

      const reader = await makeAdapter();
      assert(
        deepEqual(await reader.getExercise(exercise.id), exercise),
        'the exercise catalogue is unchanged',
      );
      assert(
        deepEqual(await reader.getSettings(), settings),
        'Settings is unchanged',
      );
      assert(
        deepEqual(await reader.getDraft(), draft),
        'the draft is unchanged',
      );
    },
  },
  {
    name: 'retention-5: a session logged later the same calendar day as the cutoff is kept, not removed',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      // Cutoff denotes the start of 2026-03-01 (FR-009a) — a session later
      // that same day must survive even though its own time-of-day is
      // after the cutoff instant's clock time.
      const sameDaySession = makeSession({
        id: 'sess-same-day' as SessionId,
        dateTime: '2026-03-01T20:00:00.000Z',
      });
      await writer.saveSession(sameDaySession);

      const removed = await writer.deleteSessionsBefore(
        '2026-03-01T00:00:00.000Z',
      );
      assert(
        removed === 0,
        `expected the same-day session to be kept, removed=${removed}`,
      );

      const reader = await makeAdapter();
      assert(
        deepEqual(await reader.getSession(sameDaySession.id), sameDaySession),
        'the same-day session survives unchanged',
      );
    },
  },
];

// Draft (contracts/storage-adapters.md scenarios 4-5, US2)

const draftScenarios: Scenario[] = [
  {
    name: 'US2-1: a saved Draft survives a restart when not discarded or promoted',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const draft = makeDraft({
        blocks: [
          {
            id: 'block-1',
            type: 'straightSets',
            exercises: [
              {
                id: 'entry-1',
                exerciseId: 'ex-1' as ExerciseId,
                notes: '',
                sets: [
                  {
                    id: 'set-1',
                    load: createLoad({ kind: 'weight', value: 60, unit: 'kg' }),
                    volume: createVolume({ kind: 'reps', count: 8 }),
                    setKind: 'working',
                    completed: true,
                  },
                ],
              },
            ],
          },
        ],
      });
      await writer.saveDraft(draft);

      const reader = await makeAdapter();
      assert(
        deepEqual(await reader.getDraft(), draft),
        'getDraft returns the same draft after restart',
      );
    },
  },
  {
    name: 'US2-2: discardDraft leaves nothing behind after a restart',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      await writer.saveDraft(makeDraft());
      await writer.discardDraft();

      const reader = await makeAdapter();
      assert(
        (await reader.getDraft()) === undefined,
        'getDraft returns undefined after discardDraft and a restart',
      );
    },
  },
];

// Sample catalogue (spec 020, ADR-0047)

const seedScenarios: Scenario[] = [
  {
    name: 'seed-1: samples fill an empty catalogue once, and only an empty one',
    async run(makeAdapter) {
      const storage = await makeAdapter();
      const ids = async () =>
        (await (await makeAdapter()).listExercises()).map((e) => e.id).join();

      await storage.seedCatalogue([makeExercise()]);
      assert((await ids()) === 'ex-1', 'the samples were not stored');

      const other = makeExercise({
        id: 'ex-2' as ExerciseId,
        canonicalName: 'Deadlift',
      });
      await (await makeAdapter()).seedCatalogue([other]);
      assert((await ids()) === 'ex-1', 'a catalogue with exercises changed');
    },
  },
];

// Settings (spec 006 contracts/storage-port-additions.md, cases 1-2)

const settingsScenarios: Scenario[] = [
  {
    name: 'settings-1: getSettings on a never-written device returns undefined',
    async run(makeAdapter) {
      const adapter = await makeAdapter();
      assert(
        (await adapter.getSettings()) === undefined,
        'getSettings is undefined before any saveSettings call (mirrors getDraft())',
      );
    },
  },
  {
    name: 'settings-2: saveSettings then getSettings round-trips exactly, durably',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const settings = makeSettings();
      await writer.saveSettings(settings);

      const reader = await makeAdapter();
      assert(
        deepEqual(await reader.getSettings(), settings),
        'getSettings returns the saved Settings unchanged after restart',
      );
    },
  },
];

// Storage status (spec 009 contracts/storage-port-additions.md) — the two
// adapter-agnostic cases. The File System Access-specific ones (no folder
// chosen yet; a lost permission surfaced via `getStorageStatus` and
// resolved via `reconfirmFileSystemAccess`) need real fault injection the
// same way scenario 16 does — see
// test/e2e/file-system-adapter.contract.spec.ts.

const storageStatusScenarios: Scenario[] = [
  {
    name: 'storage-status-1: getStorageStatus never throws and reports a valid kind on a never-written device',
    async run(makeAdapter) {
      const adapter = await makeAdapter();
      const status = await adapter.getStorageStatus();
      assert(
        status.kind === 'indexed-db' || status.kind === 'file-system',
        "getStorageStatus reports one of ADR-0002's two adapter kinds",
      );
    },
  },
  {
    name: 'storage-status-2: reconfirmFileSystemAccess never throws on an adapter with no permission concept',
    async run(makeAdapter) {
      const adapter = await makeAdapter();
      const status = await adapter.getStorageStatus();
      // Only meaningful on the IndexedDB/in-memory adapters — the File
      // System adapter's own e2e suite exercises the real
      // permission-lost/reconfirm path with fault injection instead.
      if (status.kind !== 'indexed-db') return;
      await adapter.reconfirmFileSystemAccess();
    },
  },
];

// Bulk atomic write: importBulk / resetToFreshInstall (spec 006
// contracts/storage-port-additions.md, cases 3-7)

const bulkWriteScenarios: Scenario[] = [
  {
    name: 'bulk-1: importBulk with no singleton fields adds sessions/exercises and leaves settings/draft untouched',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      await writer.saveSettings(makeSettings());
      await writer.saveDraft(makeDraft());

      const newSession = makeSession({ id: 'bulk-new-sess' as SessionId });
      const newExercise = makeExercise({ id: 'bulk-new-ex' as ExerciseId });
      const input: BulkImportInput = {
        sessions: [newSession],
        exercises: [newExercise],
        schemaVersion: CURRENT_SCHEMA_VERSION,
      };
      await writer.importBulk(input);

      const reader = await makeAdapter();
      assert(
        deepEqual(await reader.getSession(newSession.id), newSession),
        'the new session is added',
      );
      assert(
        deepEqual(await reader.getExercise(newExercise.id), newExercise),
        'the new exercise is added',
      );
      assert(
        deepEqual(await reader.getSettings(), makeSettings()),
        'settings are untouched when absent from the import input',
      );
      assert(
        deepEqual(await reader.getDraft(), makeDraft()),
        'the draft is untouched when absent from the import input',
      );
    },
  },
  {
    name: 'bulk-2: importBulk replaces a session/exercise sharing an existing id, exactly',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const original = makeSession({
        id: 'bulk-replace-sess' as SessionId,
        notes: 'before',
      });
      await writer.saveSession(original);
      const originalExercise = makeExercise({
        id: 'bulk-replace-ex' as ExerciseId,
        canonicalName: 'Before name',
      });
      await writer.saveExercise(originalExercise);

      const replacementSession = { ...original, notes: 'after' };
      const replacementExercise = {
        ...originalExercise,
        canonicalName: 'After name',
      };
      await writer.importBulk({
        sessions: [replacementSession],
        exercises: [replacementExercise],
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });

      const reader = await makeAdapter();
      assert(
        (await reader.getSession(original.id))?.notes === 'after',
        'the session is replaced, not merged',
      );
      assert(
        (await reader.getExercise(originalExercise.id))?.canonicalName ===
          'After name',
        'the exercise is replaced, not merged',
      );
    },
  },
  {
    name: 'bulk-4: importBulk settles categories on what is stored then (spec 016 FR-004)',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const legs = { name: 'Legs', color: 'green' } as const;
      const stays = makeExercise({
        id: 'stays' as ExerciseId,
        category: legs,
      });
      await writer.saveExercise(stays);
      const incoming = makeExercise({
        id: 'incoming' as ExerciseId,
        category: { name: 'legs', color: 'blue' },
      });
      await writer.importBulk({
        sessions: [],
        exercises: [incoming],
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });
      assert(
        deepEqual((await writer.getExercise(incoming.id))?.category, legs),
        'the import takes the colour in use',
      );
    },
  },
  {
    name: 'bulk-5: importBulk replaces exercises everywhere they are named, whatever was logged since (spec 021 FR-006)',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const [from, into, other] = ['from', 'into', 'other'] as ExerciseId[];
      const naming = (id: ExerciseId) => [
        {
          type: 'straightSets' as const,
          exercises: [{ exerciseId: id, notes: '', sets: [] }],
        },
      ];
      const draftNaming = (id: ExerciseId) =>
        makeDraft({
          blocks: naming(id).map((block) => ({
            ...block,
            id: 'b',
            exercises: block.exercises.map((e) => ({ ...e, id: 'e' })),
          })),
        });
      const session = (id: string, exerciseId: ExerciseId) =>
        makeSession({ id: id as SessionId, blocks: naming(exerciseId) });
      await writer.saveExercise(
        makeExercise({
          id: from!,
          category: { name: 'Legs', color: 'green' },
        }),
      );
      await writer.saveExercise(makeExercise({ id: other! }));
      await writer.saveSession(session('mine', from!));
      await writer.saveSession(session('unrelated', other!));
      await writer.saveSession(session('both', from!));
      await writer.saveDraft(draftNaming(from!));

      const category = { name: 'legs', color: 'blue' } as const;
      await writer.importBulk({
        sessions: [session('both', into!), session('theirs', from!)],
        exercises: [makeExercise({ id: into!, category })],
        replacedExercises: [{ from: from!, into: into! }],
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });

      const reader = await makeAdapter();
      const ids = (await reader.listExercises()).map(({ id }) => id).sort();
      assert(deepEqual(ids, ['into', 'other']), `catalogue: ${ids.join()}`);
      assert(
        deepEqual((await reader.getExercise(into!))?.category, category),
        'the category of a replaced exercise is not one that stays',
      );
      const named = async (id: string) =>
        (await reader.getSession(id as SessionId))?.blocks[0]?.exercises[0]
          ?.exerciseId;
      for (const id of ['mine', 'both', 'theirs']) {
        assert((await named(id)) === into, `${id} names ${await named(id)}`);
      }
      assert((await named('unrelated')) === other, 'another one was changed');
      assert(
        deepEqual(await reader.getDraft(), draftNaming(into!)),
        'the draft still names the replaced exercise',
      );
    },
  },
  {
    name: 'catalogue-change: concurrent changes each start from the last one, all or none',
    async run(makeAdapter) {
      const [one, other] = [await makeAdapter(), await makeAdapter()];
      const id = 'shared' as ExerciseId;
      await one.saveExercise(makeExercise({ id, aliases: [] }));
      const addAlias = (storage: StoragePort, alias: string) =>
        storage.changeExercises((catalogue) =>
          catalogue
            .filter((exercise) => exercise.id === id)
            .map((exercise) => ({
              ...exercise,
              aliases: [...exercise.aliases, alias],
            })),
        );
      await Promise.all([
        addAlias(one, 'a'),
        addAlias(other, 'b'),
        addAlias(one, 'c'),
      ]);
      const aliases = (await other.getExercise(id))?.aliases ?? [];
      assert([...aliases].sort().join() === 'a,b,c', `got ${aliases.join()}`);

      let refused = false;
      await one
        .changeExercises((catalogue) => {
          for (const exercise of catalogue) exercise.aliases.push('d');
          throw new StorageError('refused');
        })
        .catch(() => (refused = true));
      assert(refused, 'a change that throws is rejected');
      assert(
        (await one.getExercise(id))?.aliases.length === 3,
        'and stores nothing',
      );
    },
  },
  {
    name: 'bulk-3: importBulk including settings/loggingDraft replaces each; sets the stored schema version',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      await writer.saveSettings(makeSettings({ theme: 'light' }));

      const importedSettings = makeSettings({ theme: 'dark' });
      const importedDraft = makeDraft({ id: 'imported-draft' });
      await writer.importBulk({
        sessions: [],
        exercises: [],
        settings: importedSettings,
        loggingDraft: importedDraft,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });

      const reader = await makeAdapter();
      assert(
        deepEqual(await reader.getSettings(), importedSettings),
        'settings are replaced when present in the import input',
      );
      assert(
        deepEqual(await reader.getDraft(), importedDraft),
        'the draft is replaced when present in the import input',
      );
      assert(
        (await reader.getSchemaVersion()) === CURRENT_SCHEMA_VERSION,
        'importBulk sets the stored schema version to the input value',
      );
    },
  },
  {
    name: 'reset-1: resetToFreshInstall wipes sessions/draft/settings and replaces the catalogue with exactly the seed set',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      await writer.saveSession(makeSession({ id: 'to-be-wiped' as SessionId }));
      await writer.saveExercise(
        makeExercise({ id: 'user-added' as ExerciseId }),
      );
      await writer.saveDraft(makeDraft());
      await writer.saveSettings(makeSettings());

      const seed = [makeExercise({ id: 'seed-1' as ExerciseId })];
      await writer.resetToFreshInstall(seed);

      const reader = await makeAdapter();
      assert(
        deepEqual(await reader.listSessions(ALL_TIME), []),
        'every session is gone after reset',
      );
      assert(
        deepEqual(await reader.listExercises(), seed),
        'the catalogue is replaced with exactly the passed seed exercises',
      );
      assert(
        (await reader.getDraft()) === undefined,
        'the draft is discarded after reset',
      );
      assert(
        (await reader.getSettings()) === undefined,
        'settings are cleared (undefined, same as a fresh install) after reset',
      );
      assert(
        (await reader.getSchemaVersion()) === CURRENT_SCHEMA_VERSION,
        'the stored schema version is CURRENT_SCHEMA_VERSION after reset, never a stale literal',
      );
    },
  },
];

// Schema version (contracts/storage-adapters.md scenarios 8, 10, 11 — US4; see module doc comment on scenario 9)

const schemaVersionScenarios: Scenario[] = [
  {
    name: 'US4-1: a never-initialized device opens with no migration and adopts the current version on first write',
    async run(makeAdapter) {
      const adapter = await makeAdapter();
      assert(
        (await adapter.getSchemaVersion()) === 0,
        'getSchemaVersion is 0 (never-initialized sentinel) before any write',
      );
      await adapter.saveSettings(makeSettings());
      assert(
        (await adapter.getSchemaVersion()) >= 1,
        'getSchemaVersion is at least 1 after the first real write',
      );
    },
  },
  {
    name: 'US4-2: a device at the current schema version opens normally with no data change',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const settings = makeSettings();
      await writer.saveSettings(settings);
      const versionBefore = await writer.getSchemaVersion();

      const reader = await makeAdapter();
      assert(
        (await reader.getSchemaVersion()) === versionBefore,
        'getSchemaVersion is unchanged on a same-version open',
      );
      assert(
        deepEqual(await reader.getSettings(), settings),
        'data is unchanged on a same-version open',
      );
    },
  },
  {
    name: 'US4-3: a device at a newer schema version than this app understands refuses every write',
    async run(makeAdapter) {
      const seeder = await makeAdapter();
      await seeder.setSchemaVersion(999);

      const adapter = await makeAdapter();
      let threw: unknown;
      try {
        await adapter.saveSettings(makeSettings());
      } catch (error) {
        threw = error;
      }
      assert(
        threw instanceof StorageError,
        'a write on a too-new device rejects with StorageError',
      );
      assert(
        (threw as StorageError).kind === 'schema-too-new',
        'the rejection kind is schema-too-new',
      );

      const verifier = await makeAdapter();
      assert(
        (await verifier.getSchemaVersion()) === 999,
        'the stored (too-new) schema version is left untouched',
      );
    },
  },
];

// Cascades and atomicity (contracts/storage-adapters.md scenarios 12-13)

const cascadeScenarios: Scenario[] = [
  {
    name: 'mergeExercises reassigns every referencing Session Set and repoints a referencing Draft, durably',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const survivor = makeExercise({
        id: 'ex-survivor' as ExerciseId,
        canonicalName: 'Back squat',
      });
      const loser = makeExercise({
        id: 'ex-loser' as ExerciseId,
        canonicalName: 'Squats',
      });
      await writer.saveExercise(survivor);
      await writer.saveExercise(loser);
      const session = makeSession({
        id: 'sess-merge' as SessionId,
        blocks: [
          {
            type: 'straightSets',
            exercises: [
              {
                exerciseId: loser.id,
                notes: '',
                sets: [
                  createSet({
                    volume: createVolume({ kind: 'reps', count: 5 }),
                    load: createLoad({ kind: 'none' }),
                    setKind: 'working',
                    completed: true,
                  }),
                ],
              },
            ],
          },
        ],
      });
      await writer.saveSession(session);
      const draft = makeDraft({
        blocks: [
          {
            id: 'block-1',
            type: 'straightSets',
            exercises: [
              {
                id: 'entry-1',
                exerciseId: loser.id,
                notes: '',
                sets: [],
              },
            ],
          },
        ],
      });
      await writer.saveDraft(draft);

      await writer.mergeExercises(survivor.id, loser.id);

      const reader = await makeAdapter();
      const reloadedSession = await reader.getSession(session.id);
      assert(
        reloadedSession?.blocks[0]?.exercises[0]?.exerciseId === survivor.id,
        'the Session Set is reassigned to the survivor after restart',
      );
      const reloadedSurvivor = await reader.getExercise(survivor.id);
      assert(
        (reloadedSurvivor?.aliases ?? []).includes('Squats'),
        'the survivor gains the loser name as an alias after restart',
      );
      assert(
        (await reader.getExercise(loser.id)) === undefined,
        'the loser exercise is gone after restart',
      );
      const reloadedDraft = await reader.getDraft();
      assert(
        reloadedDraft?.blocks[0]?.exercises[0]?.exerciseId === survivor.id,
        'the draft reference is repointed to the survivor after restart',
      );
    },
  },
  {
    name: 'deleteExerciseCascade removes every referencing ExerciseEntry/Set and prunes a referencing Draft, durably',
    async run(makeAdapter) {
      const writer = await makeAdapter();
      const exercise = makeExercise({ id: 'ex-to-delete' as ExerciseId });
      await writer.saveExercise(exercise);
      const session = makeSession({
        id: 'sess-cascade' as SessionId,
        blocks: [
          {
            type: 'straightSets',
            exercises: [
              {
                exerciseId: exercise.id,
                notes: '',
                sets: [
                  createSet({
                    volume: createVolume({ kind: 'reps', count: 5 }),
                    load: createLoad({ kind: 'none' }),
                    setKind: 'working',
                    completed: true,
                  }),
                ],
              },
            ],
          },
        ],
      });
      await writer.saveSession(session);
      const draft = makeDraft({
        blocks: [
          {
            id: 'block-1',
            type: 'straightSets',
            exercises: [
              { id: 'entry-1', exerciseId: exercise.id, notes: '', sets: [] },
            ],
          },
        ],
      });
      await writer.saveDraft(draft);

      await writer.deleteExerciseCascade(exercise.id);

      const reader = await makeAdapter();
      assert(
        (await reader.getExercise(exercise.id)) === undefined,
        'the exercise is gone after restart',
      );
      const reloadedSession = await reader.getSession(session.id);
      assert(
        deepEqual(reloadedSession?.blocks[0]?.exercises, []),
        'the Session ExerciseEntry is removed after restart',
      );
      const reloadedDraft = await reader.getDraft();
      assert(
        deepEqual(reloadedDraft?.blocks[0]?.exercises, []),
        'the draft ExerciseEntry is pruned, block kept, after restart',
      );
    },
  },
  {
    name: 'mergeExercises rejects identical survivor/loser ids with StorageError, writing nothing',
    async run(makeAdapter) {
      const adapter = await makeAdapter();
      const exercise = makeExercise();
      await adapter.saveExercise(exercise);
      let threw: unknown;
      try {
        await adapter.mergeExercises(exercise.id, exercise.id);
      } catch (error) {
        threw = error;
      }
      assert(threw instanceof StorageError, 'rejects with StorageError');
    },
  },
  {
    name: 'deleteExerciseCascade rejects a nonexistent id with StorageError',
    async run(makeAdapter) {
      const adapter = await makeAdapter();
      let threw: unknown;
      try {
        await adapter.deleteExerciseCascade('ex-does-not-exist' as ExerciseId);
      } catch (error) {
        threw = error;
      }
      assert(threw instanceof StorageError, 'rejects with StorageError');
    },
  },
];

// Simultaneous changes (spec 014 FR-010)

const concurrencyScenarios: Scenario[] = [
  {
    name: 'concurrency-1: exercises saved at the same time are all kept',
    async run(makeAdapter) {
      const adapter = await makeAdapter();
      const ids = ['a', 'b', 'c', 'd', 'e'];
      await Promise.all(
        ids.map((id) =>
          adapter.saveExercise(makeExercise({ id: id as ExerciseId })),
        ),
      );
      const stored = (await adapter.listExercises()).map((e) => e.id).sort();
      assert(stored.join() === ids.join(), `kept only: ${stored.join()}`);
    },
  },
  {
    name: 'concurrency-2: exercises saved at the same time from two tabs are all kept',
    async run(makeAdapter) {
      const tabs = [await makeAdapter(), await makeAdapter()];
      const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
      await Promise.all(
        ids.map((id, i) =>
          tabs[i % 2]!.saveExercise(makeExercise({ id: id as ExerciseId })),
        ),
      );
      const stored = (await tabs[0]!.listExercises()).map((e) => e.id).sort();
      assert(stored.join() === ids.join(), `kept only: ${stored.join()}`);
    },
  },
];

// Errors (contracts/storage-adapters.md scenarios 15-16)
// Scenario 15 (quota-exceeded) and 16 (permission-lost, File System Access
// only) are not run generically here — they require adapter-specific
// fault injection the harness itself sets up (research.md §3) rather than
// a makeAdapter-only scenario; see test/e2e/file-system-adapter.contract.spec.ts
// (T029) and the harness for how each is exercised.

// Two windows on one store (spec 022): a write that names what it expects to
// replace is checked against what is stored.

async function assertConflict(
  write: Promise<unknown>,
  message: string,
): Promise<void> {
  try {
    await write;
  } catch (error) {
    assert(
      error instanceof StorageError && error.kind === 'conflict',
      `${message}: rejected with ${String(error)}`,
    );
    return;
  }
  assert(false, `${message}: the write went through`);
}

const conflictScenarios: Scenario[] = [
  {
    name: 'spec022-1: a session changed or deleted elsewhere is not written over',
    async run(makeAdapter) {
      const first = await makeAdapter();
      const second = await makeAdapter();
      await first.saveSession(makeSession());
      const read = (await second.getSession(makeSession().id))!;
      const theirs = makeSession({ name: 'Push day' });
      await first.saveSession(theirs, read);

      const mine = makeSession({ notes: 'mine' });
      await assertConflict(second.saveSession(mine, read), 'changed');
      assert(
        (await second.getSession(mine.id))?.name === 'Push day',
        'the other change is still there',
      );

      await first.deleteSession(mine.id);
      await assertConflict(second.saveSession(mine, theirs), 'deleted');
      assert(
        (await second.getSession(mine.id)) === undefined,
        'the deleted session did not come back',
      );

      await second.saveSession(mine, null);
      await second.saveSession(mine, null); // Writing it again changes nothing.
      assert(
        (await first.getSession(mine.id))?.notes === 'mine',
        'asked to, it is written again',
      );
    },
  },
  {
    name: 'spec022-2: the draft another window saved is not replaced or discarded',
    async run(makeAdapter) {
      const first = await makeAdapter();
      const second = await makeAdapter();
      const theirs = makeDraft({ id: 'theirs' });
      await first.saveDraft(theirs, null);

      await assertConflict(second.saveDraft(makeDraft(), null), 'another one');
      await assertConflict(
        second.discardDraft(draftVersion(makeDraft())),
        'discard',
      );
      assert((await second.getDraft())?.id === 'theirs', 'theirs is kept');

      const later = makeDraft({
        id: 'theirs',
        lastEditedAt: '2026-09-11T09:05:00.000Z',
      });
      await first.saveDraft(later, draftVersion(theirs));
      await assertConflict(
        second.saveDraft(makeDraft({ id: 'theirs' }), draftVersion(theirs)),
        'an older version',
      );

      await first.discardDraft(draftVersion(later));
      await first.discardDraft(draftVersion(later)); // Already gone.
      await assertConflict(
        second.saveDraft(makeDraft({ id: 'theirs' }), draftVersion(later)),
        'one that is gone',
      );
      assert((await second.getDraft()) === undefined, 'it did not come back');
    },
  },
  {
    name: 'spec022-3: a draft is logged once, and not over a change made elsewhere',
    async run(makeAdapter) {
      const first = await makeAdapter();
      const second = await makeAdapter();
      const draft = makeDraft();
      const session = makeSession({ id: 'draft-1' as SessionId });
      await first.saveDraft(draft, null);
      const later = makeDraft({ lastEditedAt: '2026-09-11T09:05:00.000Z' });
      await first.saveDraft(later, draftVersion(draft));

      await assertConflict(
        second.logDraft(session, draftVersion(draft)),
        'stale draft',
      );
      assert(
        (await second.getSession(session.id)) === undefined,
        'nothing was logged',
      );
      assert((await second.getDraft()) !== undefined, 'the draft is kept');

      await first.logDraft(session, draftVersion(later));
      assert((await second.getDraft()) === undefined, 'the draft is removed');
      await assertConflict(
        second.logDraft(
          makeSession({ ...session, notes: 'stale' }),
          draftVersion(later),
        ),
        'already logged',
      );
      assert(
        (await second.getSession(session.id))?.notes === '',
        'the logged workout is unchanged',
      );
    },
  },
];

export const CONTRACT_SCENARIOS: Scenario[] = [
  ...conflictScenarios,
  ...sessionScenarios,
  ...retentionScenarios,
  ...draftScenarios,
  ...seedScenarios,
  ...settingsScenarios,
  ...storageStatusScenarios,
  ...bulkWriteScenarios,
  ...schemaVersionScenarios,
  ...cascadeScenarios,
  ...concurrencyScenarios,
];

export async function runStorageAdapterContract(
  createStore: StoreFactory,
): Promise<ContractResult> {
  const passed: string[] = [];
  const failed: ContractFailure[] = [];
  for (const scenario of CONTRACT_SCENARIOS) {
    const outcome = await runOneScenario(scenario, createStore);
    if (outcome.passed) passed.push(scenario.name);
    else failed.push({ scenario: scenario.name, error: outcome.error });
  }
  return { passed, failed };
}

/**
 * Runs exactly one named scenario against a fresh store. Exists
 * separately from `runStorageAdapterContract` so a Playwright test can
 * drive one `page.evaluate()` call per scenario instead of cramming all
 * ~15 into a single browser-side call — CI's `chromium` hit a
 * reproducible, real (not flaky — 3/3) crash specifically on the
 * File System Access contract test's single giant `page.evaluate()`
 * ("Target page, context or browser has been closed", Chromium crashpad
 * visible in the browser logs, on both the default headless-shell binary
 * and the full Chrome-for-Testing build) that never reproduced locally.
 * Isolating each scenario to its own call gives the CDP protocol a
 * boundary per scenario, and if a specific scenario is the real trigger,
 * only that one test fails instead of the whole suite silently losing
 * its browser context.
 */
export async function runOneScenario(
  scenario: Scenario,
  createStore: StoreFactory,
): Promise<{ passed: true } | { passed: false; error: string }> {
  const { makeAdapter, dispose } = await createStore();
  try {
    await scenario.run(makeAdapter);
    return { passed: true };
  } catch (error) {
    return {
      passed: false,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    await dispose?.();
  }
}

export function findScenario(name: string): Scenario | undefined {
  return CONTRACT_SCENARIOS.find((s) => s.name === name);
}
