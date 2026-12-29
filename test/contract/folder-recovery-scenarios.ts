/**
 * How the folder adapter survives what goes wrong in a real folder (spec
 * 014, ADR-0035): damaged files, interrupted changes, no space, no folder
 * yet. Each scenario runs in a real browser, on its own OPFS folder, through
 * `storage-harness.ts`; `folder-recovery.spec.ts` drives them.
 */
import type { StoragePort } from '../../src/application/ports/storage-port';
import type { StorageStatus } from '../../src/application/ports/storage-status';
import type { ExerciseId, SessionId } from '../../src/domain/ids';
import { editCategory } from '../../src/application/catalogue/categories';
import { StorageError } from '../../src/application/errors';
import {
  DEFAULT_SETTINGS,
  type Settings,
} from '../../src/application/ports/settings';
import {
  DRAFT_FILE,
  EXERCISES_FILE,
  META_FILE,
  PENDING_BULK_WRITE_FILE,
  SETTINGS_FILE,
} from '../../src/infrastructure/file-system/layout';
import {
  readText,
  writeText,
} from '../../src/infrastructure/file-system/json-files';
import { CURRENT_SCHEMA_VERSION } from '../../src/infrastructure/schema-version';
import { FIRST_LAUNCH_SCENARIOS } from './first-launch-scenarios';
import {
  assert,
  makeDraft,
  makeExercise,
  makeSession,
} from './storage-adapter-contract';

interface RecoveryContext {
  folder: FileSystemDirectoryHandle;
  /** The app opening with the folder already chosen. */
  open: () => StoragePort;
  /** The app opening with no folder; `pick` is the folder dialog. */
  openWithPicker: (
    pick: () => Promise<FileSystemDirectoryHandle>,
  ) => StoragePort;
  /** Tabs of one browser, with no folder yet: once one gets a folder, the
   * others find it. */
  openTabs: (
    ...picks: (() => Promise<FileSystemDirectoryHandle>)[]
  ) => StoragePort[];
}

export interface RecoveryScenario {
  name: string;
  run: (context: RecoveryContext) => Promise<void>;
}

const DAMAGED = '{"id": "half a fi';
const ALL = { from: '0000-01-01', to: '9999-12-31' };

async function names(folder: FileSystemDirectoryHandle): Promise<string[]> {
  const found: string[] = [];
  for await (const name of folder.keys()) found.push(name);
  return found;
}

async function failure(operation: Promise<unknown>): Promise<StorageError> {
  try {
    await operation;
  } catch (error) {
    if (error instanceof StorageError) return error;
    throw error;
  }
  throw new Error('Assertion failed: expected a StorageError');
}

async function folderStatus(storage: StoragePort) {
  const status: StorageStatus = await storage.getStorageStatus();
  assert(status.kind === 'file-system', 'expected the folder adapter');
  return status;
}

/** The app opened with no folder until `choose()` accepts the dialog. */
function withoutFolder(
  openWithPicker: RecoveryContext['openWithPicker'],
  folder: FileSystemDirectoryHandle,
): { storage: StoragePort; choose: () => Promise<void> } {
  let accept = false;
  const storage = openWithPicker(() =>
    accept
      ? Promise.resolve(folder)
      : Promise.reject(new DOMException('closed', 'AbortError')),
  );
  return {
    storage,
    choose: () => {
      accept = true;
      return storage.reconfirmFileSystemAccess();
    },
  };
}

/** Makes the next `times` writes to `name` fail, as a full disk would. */
function failWrites(name: string, error: Error, times = Infinity): () => void {
  const original = FileSystemFileHandle.prototype.createWritable;
  let left = times;
  FileSystemFileHandle.prototype.createWritable = function (options) {
    if (this.name === name && left > 0) {
      left -= 1;
      return Promise.reject(error);
    }
    return original.call(this, options);
  };
  return () => {
    FileSystemFileHandle.prototype.createWritable = original;
  };
}

const noSpace = () => new DOMException('full', 'QuotaExceededError');

async function seedTwoExercises(storage: StoragePort): Promise<void> {
  const entry = (id: string) => ({
    exerciseId: id as ExerciseId,
    notes: '',
    sets: [],
  });
  for (const id of ['keep', 'gone']) {
    await storage.saveExercise(
      makeExercise({ id: id as ExerciseId, canonicalName: id }),
    );
  }
  await storage.saveSession(
    makeSession({
      blocks: [{ type: 'straightSets', exercises: [entry('gone')] }],
    }),
  );
}

export const RECOVERY_SCENARIOS: RecoveryScenario[] = [
  {
    name: 'a damaged session file is skipped, named and left as it was',
    async run({ folder, open }) {
      await open().saveSession(makeSession());
      for (const [file, text] of [
        ['broken.json', DAMAGED],
        ['odd.json', '{"id":"odd"}'],
      ] as const) {
        await writeText(folder, `sessions/${file}`, text);
      }

      const storage = open();
      const sessions = await storage.listSessions(ALL);
      assert(sessions.length === 1, `listed ${sessions.length} sessions`);
      const { unreadableFiles } = await folderStatus(storage);
      assert(
        [...unreadableFiles].sort().join() ===
          'sessions/broken.json,sessions/odd.json',
        `named: ${unreadableFiles.join()}`,
      );
      assert(
        (await storage.deleteSessionsBefore('9999-01-01')) === 1,
        'only the readable session should be deleted',
      );
      assert(
        (await readText(folder, 'sessions/broken.json')) === DAMAGED,
        'the damaged file changed',
      );
    },
  },
  {
    name: 'a file stops being named once it can be read again',
    async run({ folder, open }) {
      const storage = open();
      await writeText(folder, 'sessions/sess-1.json', DAMAGED);
      await storage.listSessions(ALL);
      await writeText(
        folder,
        'sessions/sess-1.json',
        JSON.stringify(makeSession()),
      );
      await storage.listSessions(ALL);
      const { unreadableFiles } = await folderStatus(storage);
      assert(unreadableFiles.length === 0, 'still named after being repaired');
    },
  },
  {
    name: 'a damaged catalogue refuses changes instead of being replaced',
    async run({ folder, open }) {
      await writeText(folder, EXERCISES_FILE, DAMAGED);
      const storage = open();
      assert((await storage.listExercises()).length === 0, 'expected none');
      const saved = await failure(storage.saveExercise(makeExercise()));
      assert(saved.kind === 'unreadable', `save: ${String(saved.kind)}`);
      const imported = await failure(
        storage.importBulk({
          sessions: [makeSession()],
          exercises: [makeExercise()],
          schemaVersion: CURRENT_SCHEMA_VERSION,
        }),
      );
      assert(imported.kind === 'unreadable', 'the import should be refused');
      assert(
        (await readText(folder, EXERCISES_FILE)) === DAMAGED,
        'the damaged catalogue changed',
      );
      assert(
        (await storage.listSessions(ALL)).length === 0,
        'the refused import wrote a session',
      );
      // Logging is not the catalogue's problem.
      await storage.saveSession(makeSession());
      assert((await storage.listSessions(ALL)).length === 1, 'not logged');
    },
  },
  {
    name: 'a damaged version file does not stop saving',
    async run({ folder, open }) {
      await open().saveExercise(makeExercise());
      await writeText(folder, META_FILE, DAMAGED);
      const storage = open();
      await storage.saveSession(makeSession());
      assert((await storage.listSessions(ALL)).length === 1, 'not saved');
      assert((await storage.listExercises()).length === 1, 'exercise lost');
      assert(
        (await storage.getSchemaVersion()) === CURRENT_SCHEMA_VERSION,
        'the version was not repaired',
      );
    },
  },
  {
    name: 'a damaged draft is copied before the next one replaces it',
    async run({ folder, open }) {
      await writeText(folder, DRAFT_FILE, DAMAGED);
      const storage = open();
      assert((await storage.getDraft()) === undefined, 'expected no draft');
      await storage.saveDraft(makeDraft());
      assert((await storage.getDraft())?.id === 'draft-1', 'draft not saved');
      const copy = (await names(folder)).find((n) => n.includes('.kept-'));
      assert(copy !== undefined, 'no copy was kept');
      assert((await readText(folder, copy)) === DAMAGED, 'the copy differs');
    },
  },
  {
    name: 'an interrupted merge is finished the next time the app opens',
    async run({ open }) {
      const storage = open();
      await seedTwoExercises(storage);
      // The catalogue lands, the session doesn't.
      const restore = failWrites('sess-1.json', noSpace());
      const error = await failure(
        storage.mergeExercises('keep' as ExerciseId, 'gone' as ExerciseId),
      );
      restore();
      assert(error.kind === 'quota-exceeded', `got ${String(error.kind)}`);

      const reopened = open();
      const exercises = await reopened.listExercises();
      assert(exercises.map((e) => e.id).join() === 'keep', 'merge half done');
      assert(exercises[0]!.aliases.join() === 'gone', 'alias lost or repeated');
      const session = await reopened.getSession('sess-1' as SessionId);
      assert(
        session?.blocks[0]?.exercises[0]?.exerciseId === 'keep',
        'the session still points at the merged exercise',
      );
    },
  },
  {
    name: 'an interrupted delete is finished the next time the app opens',
    async run({ open }) {
      const storage = open();
      await seedTwoExercises(storage);
      const restore = failWrites('sess-1.json', noSpace());
      await failure(storage.deleteExerciseCascade('gone' as ExerciseId));
      restore();

      const session = await open().getSession('sess-1' as SessionId);
      assert(
        session?.blocks[0]?.exercises.length === 0,
        'the deleted exercise is still in the session',
      );
    },
  },
  {
    name: 'an import that can never finish is set aside once',
    async run({ folder, open }) {
      await open().saveSession(makeSession());
      // What versions before spec 014 left behind after importing this id:
      // a subfolder of `sessions` that can never be written as a file.
      await writeText(
        folder,
        PENDING_BULK_WRITE_FILE,
        JSON.stringify({
          kind: 'import',
          input: {
            sessions: [makeSession({ id: '2026/01/01' as SessionId })],
            exercises: [],
            schemaVersion: CURRENT_SCHEMA_VERSION,
          },
        }),
      );

      const storage = open();
      const sessions = await storage.listSessions(ALL);
      assert(sessions.length === 1, `listed ${sessions.length} sessions`);
      const files = await names(folder);
      assert(!files.includes(PENDING_BULK_WRITE_FILE), 'still pending');
      assert(
        files.filter((n) => n.startsWith('_set-aside-')).length === 1,
        `files: ${files.join()}`,
      );
      const { unreadableFiles } = await folderStatus(storage);
      assert(unreadableFiles[0]!.startsWith('_set-aside-'), 'not named');
      await storage.saveSettings(DEFAULT_SETTINGS);
    },
  },
  {
    name: 'an import without space stays pending, readable, and finishes later',
    async run({ folder, open }) {
      const storage = open();
      await storage.saveSession(makeSession());
      const restore = failWrites('imported.json', noSpace());
      await failure(
        storage.importBulk({
          sessions: [makeSession({ id: 'imported' as SessionId })],
          exercises: [],
          schemaVersion: CURRENT_SCHEMA_VERSION,
        }),
      );
      assert(
        (await storage.listSessions(ALL)).length === 2,
        'the import should be shown whole',
      );
      const blocked = await failure(storage.saveSettings(DEFAULT_SETTINGS));
      assert(blocked.kind === 'quota-exceeded', 'a write should say why');
      restore();

      await storage.saveSettings(DEFAULT_SETTINGS);
      assert((await storage.listSessions(ALL)).length === 2, 'not finished');
      assert(
        !(await names(folder)).includes(PENDING_BULK_WRITE_FILE),
        'still pending',
      );
    },
  },
  {
    name: 'an import cut off while replacing an exercise never leaves it named and missing (spec 021 FR-006)',
    async run({ folder, open }) {
      const [gone, keep] = ['gone', 'keep'] as ExerciseId[];
      await seedTwoExercises(open());
      const named = async (storage: StoragePort) =>
        (await storage.listSessions(ALL))[0]?.blocks[0]?.exercises[0]
          ?.exerciseId;
      const stored = async (name: string) =>
        JSON.parse((await readText(folder, name)) ?? '[]') as { id: string }[];

      const restore = failWrites('sess-1.json', noSpace());
      const error = await failure(
        open().importBulk({
          sessions: [],
          exercises: [makeExercise({ id: keep!, canonicalName: 'gone' })],
          replacedExercises: [{ from: gone!, into: keep! }],
          schemaVersion: CURRENT_SCHEMA_VERSION,
        }),
      );
      assert(error.finishesLater, 'it should finish later');
      const onDisk = (await stored(EXERCISES_FILE)).map(({ id }) => id);
      assert(onDisk.includes('gone'), 'removed while a session names it');
      assert((await named(open())) === keep, 'not shown whole');
      restore();

      const storage = open();
      await storage.saveSettings(DEFAULT_SETTINGS);
      const ids = (await stored(EXERCISES_FILE)).map(({ id }) => id);
      assert(ids.join() === 'keep', `catalogue: ${ids.join()}`);
      assert((await named(storage)) === keep, 'the session was left behind');
    },
  },
  {
    name: 'a session with a damaged set, or a catalogue with a damaged exercise, is skipped',
    async run({ folder, open }) {
      const odd = makeSession({ id: 'odd' as SessionId });
      await open().saveSession(makeSession());
      await writeText(
        folder,
        'sessions/odd.json',
        JSON.stringify({
          ...odd,
          blocks: [
            {
              type: 'straightSets',
              exercises: [{ exerciseId: 'ex-1', notes: '', sets: [{}] }],
            },
          ],
        }),
      );
      await writeText(folder, EXERCISES_FILE, '[{}]');
      const storage = open();
      assert((await storage.listSessions(ALL)).length === 1, 'not skipped');
      assert((await storage.listExercises()).length === 0, 'not skipped');
      const { unreadableFiles } = await folderStatus(storage);
      assert(unreadableFiles.length === 2, `named: ${unreadableFiles.join()}`);
    },
  },
  {
    name: 'an import over a damaged session keeps a copy of it',
    async run({ folder, open }) {
      await writeText(folder, 'sessions/sess-1.json', DAMAGED);
      const storage = open();
      await storage.importBulk({
        sessions: [makeSession()],
        exercises: [],
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });
      const { unreadableFiles } = await folderStatus(storage);
      const copy = unreadableFiles.find((n) => n.includes('sess-1.kept-'));
      assert(copy !== undefined, `named: ${unreadableFiles.join()}`);
      assert((await readText(folder, copy)) === DAMAGED, 'the copy differs');
      assert((await storage.listSessions(ALL)).length === 1, 'not imported');
      // Still named the next time the app opens.
      const reopened = open();
      await reopened.listExercises();
      const after = await folderStatus(reopened);
      assert(after.unreadableFiles.includes(copy), 'forgotten');
    },
  },
  {
    name: 'deleting everything also removes damaged files and copies',
    async run({ folder, open }) {
      await writeText(folder, 'sessions/broken.json', DAMAGED);
      await writeText(folder, DRAFT_FILE, DAMAGED);
      await writeText(folder, EXERCISES_FILE, DAMAGED);
      const storage = open();
      await storage.saveDraft(makeDraft());
      await storage.resetToFreshInstall([makeExercise()]);
      const { unreadableFiles } = await folderStatus(storage);
      assert(unreadableFiles.length === 0, `left: ${unreadableFiles.join()}`);
      assert(
        (await names(folder)).sort().join() ===
          `${META_FILE},${EXERCISES_FILE},sessions`,
        `files: ${(await names(folder)).join()}`,
      );
    },
  },
  {
    name: 'a merge that cannot finish yet is never shown half done',
    async run({ open }) {
      const storage = open();
      await seedTwoExercises(storage);
      const restore = failWrites('sess-1.json', noSpace());
      await failure(
        storage.mergeExercises('keep' as ExerciseId, 'gone' as ExerciseId),
      );
      const session = await storage.getSession('sess-1' as SessionId);
      const listed = await storage.listSessions(ALL);
      const exercises = await storage.listExercises();
      restore();
      assert(exercises.map((e) => e.id).join() === 'keep', 'catalogue');
      for (const shown of [session, listed[0]]) {
        assert(
          shown?.blocks[0]?.exercises[0]?.exerciseId === 'keep',
          'the session still names the merged exercise',
        );
      }
    },
  },
  {
    name: 'a change stopped by a busy file is finished later, not set aside',
    async run({ folder, open }) {
      const storage = open();
      await seedTwoExercises(storage);
      const restore = failWrites(
        'sess-1.json',
        new DOMException('busy', 'NoModificationAllowedError'),
      );
      await failure(storage.deleteExerciseCascade('gone' as ExerciseId));
      await failure(storage.saveSettings(DEFAULT_SETTINGS));
      restore();
      assert(
        (await names(folder)).includes(PENDING_BULK_WRITE_FILE),
        'no longer pending',
      );
      await storage.saveSettings(DEFAULT_SETTINGS);
      const session = await storage.getSession('sess-1' as SessionId);
      assert(session?.blocks[0]?.exercises.length === 0, 'not finished');
    },
  },
  {
    name: 'a journal without a change in it is set aside',
    async run({ folder, open }) {
      for (const text of ['null', 'false', '{"kind":"other"}']) {
        await writeText(folder, PENDING_BULK_WRITE_FILE, text);
        await open().listSessions(ALL);
        const files = await names(folder);
        assert(!files.includes(PENDING_BULK_WRITE_FILE), `${text}: pending`);
        const aside = files.filter((n) => n.startsWith('_set-aside-'));
        assert(aside.length === 1, `${text}: ${files.join()}`);
        assert((await readText(folder, aside[0]!)) === text, 'changed');
        await folder.removeEntry(aside[0]!);
      }
    },
  },
  {
    name: 'an unfinished import in a chosen folder keeps what both hold',
    async run({ folder, openWithPicker }) {
      const id = (name: string) => name as ExerciseId;
      await writeText(
        folder,
        EXERCISES_FILE,
        JSON.stringify([makeExercise({ id: id('disk') })]),
      );
      await writeText(
        folder,
        PENDING_BULK_WRITE_FILE,
        JSON.stringify({
          kind: 'import',
          input: {
            sessions: [],
            exercises: [makeExercise({ id: id('imported') })],
            loggingDraft: makeDraft({ notes: 'imported' }),
            schemaVersion: CURRENT_SCHEMA_VERSION,
          },
        }),
      );
      const { storage, choose } = withoutFolder(openWithPicker, folder);
      await storage.saveExercise(makeExercise({ id: id('queued') }));
      await storage.saveDraft(makeDraft({ notes: 'queued' }));
      await choose();
      const ids = (await storage.listExercises()).map((e) => e.id).sort();
      assert(ids.join() === 'disk,imported,queued', `kept: ${ids.join()}`);
      assert((await storage.getDraft())?.notes === 'queued', 'older draft');
    },
  },
  {
    name: 'a folder chosen late keeps the preferences nobody changed',
    async run({ folder, open, openWithPicker }) {
      const stored: Settings = {
        ...DEFAULT_SETTINGS,
        theme: 'dark',
        firstDayOfWeek: 'sunday',
        quickIncrements: { durationSeconds: 5, distanceMetres: 100 },
      };
      const light: Settings = {
        ...DEFAULT_SETTINGS,
        theme: 'light',
        quickIncrements: { durationSeconds: 10, distanceMetres: 50 },
      };
      const check = async (storage: StoragePort) => {
        const now = await storage.getSettings();
        assert(now?.theme === 'light', 'the change is lost');
        assert(now.quickIncrements.durationSeconds === 10, 'seconds lost');
        assert(now.quickIncrements.distanceMetres === 100, 'metres lost');
        assert(now.firstDayOfWeek === 'sunday', 'the rest is lost');
      };
      await open().saveSettings(stored);
      const late = withoutFolder(openWithPicker, folder);
      await late.storage.saveSettings(light);
      await late.choose();
      await check(late.storage);

      await open().saveSettings(stored);
      const direct = openWithPicker(() => Promise.resolve(folder));
      await direct.saveSettings({ ...light, firstDayOfWeek: 'monday' });
      await check(open());
      // Going back to a default is a change too.
      await direct.saveSettings({ ...light, theme: 'system' });
      assert((await open().getSettings())?.theme === 'system', 'not changed');
    },
  },
  {
    name: 'an unfinished workout already in the chosen folder is not lost',
    async run({ folder, open, openWithPicker }) {
      await open().saveDraft(makeDraft({ notes: 'other visit' }));
      const logged = withoutFolder(openWithPicker, folder);
      await logged.storage.saveDraft(makeDraft({ id: 'draft-2' as never }));
      await logged.storage.saveSession(makeSession());
      await logged.storage.discardDraft();
      await logged.choose();
      assert(
        (await logged.storage.getDraft())?.notes === 'other visit',
        'logging a workout deleted it',
      );

      const editing = withoutFolder(openWithPicker, folder);
      await editing.storage.saveDraft(makeDraft({ id: 'draft-3' as never }));
      await editing.choose();
      const { unreadableFiles } = await folderStatus(editing.storage);
      const copy = unreadableFiles.find((n) => n.startsWith('draft.kept-'));
      assert(copy !== undefined, 'no copy was kept');
      assert(
        (await readText(folder, copy))?.includes('other visit') === true,
        'the copy differs',
      );
    },
  },
  {
    name: 'the first change that opens a folder keeps the workout it held',
    async run({ folder, open, openWithPicker }) {
      for (const change of [
        (storage: StoragePort) => storage.discardDraft(),
        (storage: StoragePort) =>
          storage.saveDraft(makeDraft({ id: 'new' as never })),
        async (storage: StoragePort) => {
          await storage.saveSession(makeSession());
          await storage.discardDraft();
        },
      ]) {
        await open().saveDraft(makeDraft({ notes: 'other visit' }));
        const before = (await names(folder)).length;
        const storage = openWithPicker(() => Promise.resolve(folder));
        await change(storage);
        const kept = (await names(folder)).filter((n) =>
          n.startsWith('draft.kept-'),
        );
        assert(kept.length > 0, `no copy, ${before} files before`);
        for (const name of kept) await folder.removeEntry(name);
        // Its own drafts need no copy.
        await storage.saveDraft(makeDraft({ id: 'own' as never }));
        await storage.discardDraft();
        assert(
          !(await names(folder)).some((n) => n.startsWith('draft.kept-')),
          'its own draft was kept',
        );
      }
    },
  },
  {
    name: 'a workout whose name looks like a copy is still a workout',
    async run({ open }) {
      const id = 'bench.kept-2026-12-25T01-02-03-004Z' as SessionId;
      await open().saveSession(makeSession({ id }));
      const storage = open();
      assert((await storage.listSessions(ALL)).length === 1, 'not shown');
      const { unreadableFiles } = await folderStatus(storage);
      assert(unreadableFiles.length === 0, 'named as damaged');
    },
  },
  {
    name: 'what was confirmed before seeing the folder is asked for again',
    async run({ folder, open, openWithPicker }) {
      const id = 'push' as SessionId;
      await open().saveSession(makeSession({ id, notes: 'stored' }));
      const input = {
        sessions: [makeSession({ id: 'Push' as SessionId })],
        exercises: [],
        schemaVersion: CURRENT_SCHEMA_VERSION,
      };
      for (const change of [
        (storage: StoragePort) => storage.importBulk(input),
        (storage: StoragePort) => storage.deleteSessionsBefore('9999-01-01'),
        (storage: StoragePort) => storage.resetToFreshInstall([]),
      ]) {
        const storage = openWithPicker(() => Promise.resolve(folder));
        await failure(change(storage));
        const [stored, ...others] = await storage.listSessions(ALL);
        assert(stored?.notes === 'stored', 'the stored workout changed');
        assert(others.length === 0, 'something was imported');
      }
      const storage = openWithPicker(() => Promise.resolve(folder));
      await failure(storage.deleteSessionsBefore('9999-01-01'));
      const again = await storage.deleteSessionsBefore('9999-01-01');
      assert(again === 1, 'the second try was refused too');
    },
  },
  {
    name: 'reading a queued draft does not hide the one in the folder',
    async run({ folder, open, openWithPicker }) {
      await open().saveDraft(makeDraft({ notes: 'other visit' }));
      const { storage, choose } = withoutFolder(openWithPicker, folder);
      await storage.saveExercise(makeExercise()); // Fails before the draft.
      await storage.saveDraft(makeDraft({ id: 'draft-2' as never }));
      const restore = failWrites(EXERCISES_FILE, noSpace());
      try {
        await failure(choose());
      } finally {
        restore();
      }
      await storage.getDraft();
      await storage.saveDraft(makeDraft({ id: 'draft-2' as never }));
      assert(
        (await names(folder)).some((n) => n.startsWith('draft.kept-')),
        'no copy was kept',
      );
    },
  },
  {
    name: 'an import never replaces a workout saved after its preview',
    async run({ open }) {
      const storage = open();
      await storage.listSessions(ALL);
      await open().saveSession(makeSession({ id: 'push' as SessionId }));
      const importing = (id: string) =>
        storage.importBulk({
          sessions: [makeSession({ id: id as SessionId })],
          exercises: [],
          schemaVersion: CURRENT_SCHEMA_VERSION,
        });
      await failure(importing('Push'));
      assert((await storage.listSessions(ALL)).length === 1, 'imported');
      await importing('push');
    },
  },
  {
    name: 'a file in use is named, and its pending change waits for it',
    async run({ folder, open }) {
      await open().saveSession(makeSession({ id: 'free' as SessionId }));
      await open().saveSession(makeSession({ id: 'busy' as SessionId }));
      const original = FileSystemFileHandle.prototype.getFile;
      let busy = 'busy.json';
      FileSystemFileHandle.prototype.getFile = function () {
        return this.name === busy
          ? Promise.reject(new DOMException('in use', 'NotReadableError'))
          : original.call(this);
      };
      try {
        const storage = open();
        assert((await storage.listSessions(ALL)).length === 1, 'none shown');
        const { unreadableFiles } = await folderStatus(storage);
        assert(unreadableFiles.join() === 'sessions/busy.json', 'not named');

        busy = EXERCISES_FILE;
        const journal = JSON.stringify({
          kind: 'import',
          input: {
            sessions: [],
            exercises: [makeExercise()],
            schemaVersion: CURRENT_SCHEMA_VERSION,
          },
        });
        await writeText(folder, EXERCISES_FILE, '[]');
        await writeText(folder, PENDING_BULK_WRITE_FILE, journal);
        await failure(storage.saveSettings(DEFAULT_SETTINGS));
        // Half of it may be done: refused, not shown mixed.
        await failure(storage.listSessions(ALL));
        busy = '';
        await storage.saveSettings(DEFAULT_SETTINGS);
        assert((await storage.listExercises()).length === 1, 'set aside');
        const after = await folderStatus(storage);
        await storage.listSessions(ALL);
        assert(
          (await folderStatus(storage)).unreadableFiles.length === 0,
          `still named: ${after.unreadableFiles.join()}`,
        );
      } finally {
        FileSystemFileHandle.prototype.getFile = original;
      }
    },
  },
  {
    name: 'a workout in the folder another tab chose is kept, too',
    async run({ folder, openTabs }) {
      const [tab, other] = openTabs(
        () => Promise.reject(new DOMException('closed', 'AbortError')),
        () => Promise.resolve(folder),
      ) as [StoragePort, StoragePort];
      await tab.saveDraft(makeDraft({ id: 'here' as never }));
      await other.saveDraft(makeDraft({ notes: 'other tab' }));
      await tab.saveSettings(DEFAULT_SETTINGS);
      const copy = (await names(folder)).find((n) =>
        n.startsWith('draft.kept-'),
      );
      assert(copy !== undefined, 'no copy was kept');
      assert(
        (await readText(folder, copy))?.includes('other tab') === true,
        'the copy differs',
      );
    },
  },
  {
    name: 'two tabs asking for a folder at once end up with one',
    async run({ folder, openTabs }) {
      const second = await folder.getDirectoryHandle('second', {
        create: true,
      });
      let answer: (folder: FileSystemDirectoryHandle) => void = () => undefined;
      const [first, late] = openTabs(
        () => Promise.resolve(folder),
        () => new Promise((resolve) => (answer = resolve)),
      ) as [StoragePort, StoragePort];
      const saving = late.saveSession(makeSession({ id: 'b' as SessionId }));
      await new Promise((resolve) => setTimeout(resolve, 50)); // Dialog open.
      await first.saveSession(makeSession({ id: 'a' as SessionId }));
      answer(second);
      await failure(saving);
      await late.saveSession(makeSession({ id: 'b' as SessionId }));
      assert((await first.listSessions(ALL)).length === 2, 'split in two');
      assert((await names(second)).length === 0, 'the other one was used');
    },
  },
  {
    name: 'v7 data opens unchanged in v8 (ADR-0039)',
    async run({ folder, open }) {
      const old = JSON.stringify([
        { ...makeExercise(), movementPattern: 'squat' },
      ]);
      await writeText(folder, META_FILE, JSON.stringify({ schemaVersion: 7 }));
      await writeText(folder, EXERCISES_FILE, old);
      const storage = open();
      await storage.saveSettings(DEFAULT_SETTINGS);
      assert((await storage.listExercises()).length === 1, 'exercise lost');
      assert((await readText(folder, EXERCISES_FILE)) === old, 'rewritten');
      assert((await storage.getSchemaVersion()) === 9, 'version not raised');
    },
  },
  {
    name: 'a v8 workout opens unchanged in v9 (ADR-0052)',
    async run({ folder, open }) {
      const storage = open();
      await storage.saveSession(makeSession());
      const [stored] = await storage.listSessions(ALL);
      await writeText(folder, META_FILE, JSON.stringify({ schemaVersion: 8 }));
      const reopened = open();
      await reopened.saveSettings(DEFAULT_SETTINGS);
      const [after] = await reopened.listSessions(ALL);
      assert(JSON.stringify(after) === JSON.stringify(stored), 'changed');
      assert((await reopened.getSchemaVersion()) === 9, 'version not raised');
    },
  },
  {
    name: 'exercises made without a folder take its categories (spec 016)',
    async run({ folder, openWithPicker }) {
      await writeText(
        folder,
        EXERCISES_FILE,
        JSON.stringify([
          makeExercise({ category: { name: 'Legs', color: 'blue' } }),
        ]),
      );
      const { storage, choose } = withoutFolder(openWithPicker, folder);
      await storage.saveExercise(
        makeExercise({
          id: 'two' as ExerciseId,
          category: { name: 'legs', color: 'plum' },
        }),
      );
      // Editing one doesn't need the folder either.
      await editCategory(storage, 'legs', { name: 'legs', color: 'green' });
      await choose();
      const colors = (await storage.listExercises()).map(
        ({ category }) => category?.color,
      );
      assert(colors.join() === 'blue,blue', `got ${colors.join()}`);
    },
  },
  {
    name: 'exercises made without a folder never replace its damaged catalogue',
    async run({ folder, openWithPicker }) {
      await writeText(folder, EXERCISES_FILE, DAMAGED);
      await writeText(folder, SETTINGS_FILE, DAMAGED);
      const { storage, choose } = withoutFolder(openWithPicker, folder);
      await storage.saveExercise(makeExercise());
      await storage.saveSettings(DEFAULT_SETTINGS);
      await choose();
      const again = await failure(
        storage.saveExercise(makeExercise({ id: 'two' as ExerciseId })),
      );
      assert(again.kind === 'unreadable', `got ${String(again.kind)}`);
      assert(
        (await readText(folder, EXERCISES_FILE)) === DAMAGED,
        'the damaged catalogue changed',
      );
      assert((await folderStatus(storage)).unsavedChanges, 'not reported');
      const copy = (await names(folder)).find((n) =>
        n.startsWith('settings.kept-'),
      );
      assert(copy !== undefined, 'the damaged settings were not kept');
      await storage.saveSession(makeSession());

      await storage.resetToFreshInstall([]);
      assert((await storage.listExercises()).length === 0, 'came back');
      assert(!(await folderStatus(storage)).unsavedChanges, 'still queued');
    },
  },
  {
    name: 'an exercise in an old shape is edited as it is read',
    async run({ folder, open }) {
      const old = {
        ...makeExercise({ category: { name: 'Legs', color: 'blue' } }),
        defaultLoadType: 'band',
      };
      await writeText(folder, EXERCISES_FILE, JSON.stringify([old]));
      await writeText(
        folder,
        META_FILE,
        JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION }),
      );
      const [edited] = await editCategory(open(), 'Legs', { color: 'plum' });
      assert(
        edited?.defaultLoadType === 'freeText',
        `got ${String(edited?.defaultLoadType)}`,
      );
    },
  },
  {
    name: 'sets with a load and no volume are a valid workout and draft',
    async run({ folder, open }) {
      const sets = [
        { load: { kind: 'freeText', text: 'Red band' } } as const,
      ].map((set) => ({
        ...set,
        id: 'set-1',
        completed: true,
      }));
      const blocks = [
        {
          id: 'block-1',
          type: 'straightSets' as const,
          exercises: [
            {
              id: 'entry-1',
              exerciseId: 'ex-1' as ExerciseId,
              notes: '',
              sets,
            },
          ],
        },
      ];
      await open().saveSession(makeSession({ blocks }));
      await open().saveDraft(makeDraft({ blocks }));
      const storage = open();
      assert((await storage.listSessions(ALL)).length === 1, 'not listed');
      assert((await storage.getDraft()) !== undefined, 'the draft is lost');
      assert(
        (await folderStatus(storage)).unreadableFiles.length === 0,
        `damaged: ${(await names(folder)).join()}`,
      );
    },
  },
  {
    name: 'fields the screens draw must be text',
    async run({ folder, open }) {
      const odd = { bad: true };
      await writeText(
        folder,
        'sessions/odd.json',
        JSON.stringify({ ...makeSession(), id: 'odd', name: odd }),
      );
      await writeText(
        folder,
        EXERCISES_FILE,
        JSON.stringify([{ ...makeExercise(), category: odd }]),
      );
      const storage = open();
      assert((await storage.listSessions(ALL)).length === 0, 'session');
      assert((await storage.listExercises()).length === 0, 'catalogue');
      const { unreadableFiles } = await folderStatus(storage);
      assert(unreadableFiles.length === 2, `named: ${unreadableFiles.join()}`);
    },
  },
  {
    name: 'a journal with one damaged record changes nothing',
    async run({ folder, open }) {
      await open().saveSession(makeSession());
      await open().saveExercise(makeExercise());
      const session = await readText(folder, 'sessions/sess-1.json');
      const catalogue = await readText(folder, EXERCISES_FILE);
      const schemaVersion = CURRENT_SCHEMA_VERSION;
      for (const change of [
        {
          kind: 'import',
          input: { sessions: [{ id: 'sess-1' }], exercises: [], schemaVersion },
        },
        { kind: 'reset', seedExercises: [{}], schemaVersion },
        { kind: 'reset', seedExercises: [] },
        { kind: 'delete-before', cutoff: 'soon' },
        { kind: 'catalogue-change', exercises: [{}], sessions: [] },
      ]) {
        await writeText(
          folder,
          PENDING_BULK_WRITE_FILE,
          JSON.stringify(change),
        );
        await open().listSessions(ALL);
        assert(
          (await readText(folder, 'sessions/sess-1.json')) === session &&
            (await readText(folder, EXERCISES_FILE)) === catalogue,
          `changed by ${JSON.stringify(change)}`,
        );
      }
    },
  },
  {
    name: 'an import with a target that can not be written leaves nothing behind',
    async run({ folder, open }) {
      const sessions = await folder.getDirectoryHandle('sessions', {
        create: true,
      });
      await sessions.getDirectoryHandle('blocked.json', { create: true });
      const input = {
        sessions: [makeSession(), makeSession({ id: 'blocked' as SessionId })],
        exercises: [makeExercise()],
        schemaVersion: CURRENT_SCHEMA_VERSION,
      };
      await failure(open().importBulk(input));
      // The same, cut off after it was announced.
      await writeText(
        folder,
        PENDING_BULK_WRITE_FILE,
        JSON.stringify({ kind: 'import', input }),
      );
      const storage = open();
      assert((await storage.listSessions(ALL)).length === 0, 'a session');
      assert((await storage.listExercises()).length === 0, 'an exercise');
    },
  },
  {
    name: 'deleting everything is final, even if it is cut off',
    async run({ folder, openWithPicker }) {
      await writeText(folder, EXERCISES_FILE, DAMAGED);
      const { storage, choose } = withoutFolder(openWithPicker, folder);
      await storage.saveExercise(makeExercise());
      await choose(); // The damaged catalogue keeps this one waiting.
      const restore = failWrites(EXERCISES_FILE, noSpace());
      await failure(storage.resetToFreshInstall([]));
      restore();
      await storage.saveSettings(DEFAULT_SETTINGS);
      assert((await storage.listExercises()).length === 0, 'came back');
    },
  },
  {
    name: 'a first save that fails leaves no empty file behind',
    async run({ folder, open }) {
      const storage = open();
      await storage.saveSettings(DEFAULT_SETTINGS);
      const restore = failWrites('sess-1.json', noSpace());
      await failure(storage.saveSession(makeSession()));
      restore();
      assert(
        (await readText(folder, 'sessions/sess-1.json')) === undefined,
        'an empty file was left',
      );
      assert((await storage.listSessions(ALL)).length === 0, 'listed');
      const { unreadableFiles } = await folderStatus(storage);
      assert(unreadableFiles.length === 0, `named: ${unreadableFiles.join()}`);
    },
  },
  {
    name: 'a draft or preferences the screens can not use count as damaged',
    async run({ folder, open }) {
      const block = { type: 'straightSets', exercises: [] };
      await writeText(
        folder,
        DRAFT_FILE,
        JSON.stringify({ ...makeDraft(), blocks: [block] }),
      );
      await writeText(
        folder,
        SETTINGS_FILE,
        '{"quickIncrements":{"durationSeconds":{}}}',
      );
      const storage = open();
      assert((await storage.getDraft()) === undefined, 'draft offered');
      await storage.saveSettings(DEFAULT_SETTINGS);
      const copy = (await names(folder)).find((n) =>
        n.startsWith('settings.kept-'),
      );
      assert(copy !== undefined, 'the damaged settings were not kept');
    },
  },
  {
    name: 'a set with an unusable load is damaged',
    async run({ folder, open }) {
      const loads = [
        { kind: 'freeText' },
        { kind: 'weight', value: {}, unit: 'kg' },
      ];
      for (const [i, load] of loads.entries()) {
        const sets = [{ load, completed: true }];
        const exercises = [{ exerciseId: 'ex-1', notes: '', sets }];
        await writeText(
          folder,
          `sessions/odd-${i}.json`,
          JSON.stringify({
            ...makeSession({ id: `odd-${i}` as SessionId }),
            blocks: [{ type: 'straightSets', exercises }],
          }),
        );
      }
      assert((await open().listSessions(ALL)).length === 0, 'shown');
    },
  },
  {
    name: 'a damaged file is kept byte for byte',
    async run({ folder, open }) {
      const bytes = new Uint8Array([0x7b, 0xff, 0xfe, 0x00, 0xc3]);
      const file = await folder.getFileHandle(SETTINGS_FILE, { create: true });
      const writable = await file.createWritable();
      await writable.write(bytes);
      await writable.close();
      await open().saveSettings(DEFAULT_SETTINGS);
      const copy = (await names(folder)).find((n) =>
        n.startsWith('settings.kept-'),
      );
      const kept = await (await folder.getFileHandle(copy!)).getFile();
      assert(
        new Uint8Array(await kept.arrayBuffer()).join() === bytes.join(),
        'the copy is not the same',
      );
    },
  },
  {
    name: 'a workout under the name of another one is damaged',
    async run({ folder, open }) {
      const text = JSON.stringify(makeSession());
      await writeText(folder, 'sessions/other.json', text);
      const storage = open();
      assert((await storage.listSessions(ALL)).length === 0, 'shown');
      const { unreadableFiles } = await folderStatus(storage);
      assert(unreadableFiles.join() === 'sessions/other.json', 'not named');
    },
  },
  {
    name: 'an exercise the set form has no controls for is damaged',
    async run({ folder, open }) {
      const exercise = { ...makeExercise(), defaultLoadType: 'other' };
      await writeText(folder, EXERCISES_FILE, JSON.stringify([exercise]));
      assert((await open().listExercises()).length === 0, 'shown');
    },
  },
  {
    name: 'an unfinished change of a newer version is refused untouched',
    async run({ folder, open }) {
      await open().saveSettings(DEFAULT_SETTINGS);
      const journal = JSON.stringify({
        kind: 'import',
        input: {
          // Not damaged: a shape this version doesn't know.
          sessions: [{ ...makeSession(), blocks: {} }],
          exercises: [],
          schemaVersion: CURRENT_SCHEMA_VERSION + 1,
        },
      });
      const meta = await readText(folder, META_FILE);
      await writeText(folder, PENDING_BULK_WRITE_FILE, journal);
      for (const change of [
        (storage: StoragePort) => storage.saveSettings(DEFAULT_SETTINGS),
        (storage: StoragePort) => storage.resetToFreshInstall([]),
        // Half of it may be done, and this version can't tell which half.
        (storage: StoragePort) => storage.listSessions(ALL),
      ]) {
        const error = await failure(change(open()));
        assert(error.kind === 'schema-too-new', `got ${String(error.kind)}`);
      }
      assert(!(await names(folder)).includes('sess-1.json'), 'applied');
      assert((await readText(folder, META_FILE)) === meta, 'version changed');
      assert(
        (await readText(folder, PENDING_BULK_WRITE_FILE)) === journal,
        'the change was touched',
      );
    },
  },
  {
    name: 'a damaged journal that can not be set aside does not stop reading',
    async run({ folder, open }) {
      await open().saveSession(makeSession());
      await writeText(folder, PENDING_BULK_WRITE_FILE, DAMAGED);
      const original = FileSystemFileHandle.prototype.createWritable;
      FileSystemFileHandle.prototype.createWritable = () =>
        Promise.reject(noSpace());
      try {
        assert((await open().listSessions(ALL)).length === 1, 'not shown');
      } finally {
        FileSystemFileHandle.prototype.createWritable = original;
      }
      assert(
        (await readText(folder, PENDING_BULK_WRITE_FILE)) === DAMAGED,
        'the journal is lost',
      );
    },
  },
  {
    name: 'deleting everything works while something else does not fit',
    async run({ folder, open, openWithPicker }) {
      const { storage, choose } = withoutFolder(openWithPicker, folder);
      await storage.saveSession(makeSession());
      const restore = failWrites('sess-1.json', noSpace());
      await failure(choose()); // The queued workout doesn't fit.
      await storage.resetToFreshInstall([]);
      assert(!(await folderStatus(storage)).unsavedChanges, 'still queued');

      // Nor does the rest of an import that was cut off.
      await writeText(
        folder,
        PENDING_BULK_WRITE_FILE,
        JSON.stringify({
          kind: 'import',
          input: {
            sessions: [makeSession()],
            exercises: [],
            schemaVersion: CURRENT_SCHEMA_VERSION,
          },
        }),
      );
      await open().resetToFreshInstall([]);
      restore();
      assert((await open().listSessions(ALL)).length === 0, 'came back');
    },
  },
  {
    name: 'a read that waits for the folder to be chosen reads from it',
    async run({ folder, openWithPicker }) {
      const { storage, choose } = withoutFolder(openWithPicker, folder);
      await storage.saveSession(makeSession());
      const choosing = choose();
      const reads: Promise<unknown[]>[] = [];
      let chosen = false;
      void choosing.finally(() => (chosen = true));
      while (!chosen) {
        reads.push(storage.listSessions(ALL));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      await choosing;
      for (const sessions of await Promise.all(reads)) {
        assert(sessions.length === 1, 'the workout disappeared');
      }
    },
  },
  {
    name: 'changes made without a folder are reported, then written to it',
    async run({ folder, openWithPicker }) {
      let cancelled = true;
      const storage = openWithPicker(() =>
        cancelled
          ? Promise.reject(new DOMException('closed', 'AbortError'))
          : Promise.resolve(folder),
      );
      let changes = 0;
      storage.onStorageStatusChange(() => (changes += 1));
      assert(!(await folderStatus(storage)).unsavedChanges, 'nothing to save');

      await storage.saveSession(makeSession());
      assert((await folderStatus(storage)).unsavedChanges, 'not reported');
      assert(changes > 0, 'the change was not announced');
      const stillCancelled = await failure(storage.reconfirmFileSystemAccess());
      assert(stillCancelled.message.includes('No folder'), 'wrong reason');

      cancelled = false;
      changes = 0;
      await storage.reconfirmFileSystemAccess();
      const status = await folderStatus(storage);
      assert(!status.unsavedChanges, 'still reported as not saved');
      assert(status.folderName === folder.name, 'the folder is not known');
      assert(changes > 0, 'the save was not announced');
      assert(
        (await readText(folder, 'sessions/sess-1.json')) !== undefined,
        'the workout never reached the folder',
      );
    },
  },
  {
    name: 'changes waiting in memory survive a failure while writing them',
    async run({ folder, openWithPicker }) {
      let cancelled = true;
      const storage = openWithPicker(() =>
        cancelled
          ? Promise.reject(new DOMException('closed', 'AbortError'))
          : Promise.resolve(folder),
      );
      await storage.saveSession(makeSession());
      cancelled = false;
      const restore = failWrites('sess-1.json', noSpace());
      await failure(storage.reconfirmFileSystemAccess());
      restore();
      assert((await folderStatus(storage)).unsavedChanges, 'forgotten');
      assert((await storage.listSessions(ALL)).length === 1, 'not shown');

      await storage.reconfirmFileSystemAccess();
      assert(!(await folderStatus(storage)).unsavedChanges, 'not written');
      assert(
        (await readText(folder, 'sessions/sess-1.json')) !== undefined,
        'the workout never reached the folder',
      );
    },
  },
  {
    name: 'writes made while the folder dialog is open share it and keep their order',
    async run({ folder, openWithPicker }) {
      let dialogs = 0;
      const storage = openWithPicker(async () => {
        dialogs += 1;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return folder;
      });
      await Promise.all([
        storage.saveDraft(makeDraft({ notes: 'older' })),
        storage.saveDraft(makeDraft({ notes: 'newer' })),
      ]);
      assert(dialogs === 1, `${dialogs} dialogs were opened`);
      assert((await storage.getDraft())?.notes === 'newer', 'older one won');
    },
  },
  {
    name: 'access lost while the app is open is reported, and comes back',
    async run({ open }) {
      const storage = open();
      await storage.saveSession(makeSession());
      const restore = failWrites(
        'sess-1.json',
        new DOMException('revoked', 'NotAllowedError'),
      );
      const error = await failure(storage.saveSession(makeSession()));
      restore();
      assert(error.kind === 'permission-lost', `got ${String(error.kind)}`);
      assert(
        (await folderStatus(storage)).permission === 'needs-reconfirmation',
        'the status says there is access',
      );
      // Granted again: the next operation checks instead of assuming.
      await storage.saveSession(makeSession());

      // Lost, reconnected and lost again: each loss is announced.
      let announced = 0;
      storage.onStorageStatusChange(() => (announced += 1));
      const lose = async () => {
        const undo = failWrites(
          'sess-1.json',
          new DOMException('revoked', 'NotAllowedError'),
        );
        announced = 0;
        await failure(storage.saveSession(makeSession()));
        undo();
        return announced;
      };
      assert((await lose()) === 1, 'first loss');
      await storage.reconfirmFileSystemAccess();
      assert((await lose()) === 1, 'second loss');
    },
  },
  ...FIRST_LAUNCH_SCENARIOS,
];

export function findRecoveryScenario(
  name: string,
): RecoveryScenario | undefined {
  return RECOVERY_SCENARIOS.find((scenario) => scenario.name === name);
}
