/**
 * How the folder adapter survives what goes wrong in a real folder (spec
 * 011, ADR-0031): damaged files, interrupted changes, no space, no folder
 * yet. Each scenario runs in a real browser, on its own OPFS folder, through
 * `storage-harness.ts`; `folder-recovery.spec.ts` drives them.
 */
import type { StoragePort } from '../../src/application/ports/storage-port';
import type { StorageStatus } from '../../src/application/ports/storage-status';
import type { ExerciseId, SessionId } from '../../src/domain/ids';
import { StorageError } from '../../src/application/errors';
import { DEFAULT_SETTINGS } from '../../src/application/ports/settings';
import {
  DRAFT_FILE,
  EXERCISES_FILE,
  META_FILE,
  PENDING_BULK_WRITE_FILE,
} from '../../src/infrastructure/file-system/layout';
import {
  readText,
  writeText,
} from '../../src/infrastructure/file-system/json-file';
import { CURRENT_SCHEMA_VERSION } from '../../src/infrastructure/schema-version';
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
}

interface RecoveryScenario {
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
      const copy = (await names(folder)).find((n) => n.includes('unreadable'));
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
      // What versions before spec 011 left behind after importing this id:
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
        (await storage.listSessions(ALL)).length === 1,
        'what was there should still be readable',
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
      // Granted again: the next operation checks instead of assuming.
      await storage.saveSession(makeSession());
    },
  },
];

export function findRecoveryScenario(
  name: string,
): RecoveryScenario | undefined {
  return RECOVERY_SCENARIOS.find((scenario) => scenario.name === name);
}
