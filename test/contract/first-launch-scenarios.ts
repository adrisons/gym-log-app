/**
 * The sample exercises on a device with no data folder yet, and in the folder
 * later chosen (spec 020, ADR-0047). Run with the folder recovery scenarios,
 * each in a real browser on its own OPFS folder.
 */
import type { StoragePort } from '../../src/application/ports/storage-port';
import type { DraftBlock } from '../../src/application/logging/draft';
import type { Exercise } from '../../src/domain/exercise';
import type { ExerciseId, SessionId } from '../../src/domain/ids';
import {
  EXERCISES_FILE,
  DRAFT_FILE,
} from '../../src/infrastructure/file-system/layout';
import {
  readText,
  writeText,
} from '../../src/infrastructure/file-system/json-files';
import { CURRENT_SCHEMA_VERSION } from '../../src/infrastructure/schema-version';
import type { RecoveryScenario } from './folder-recovery-scenarios';
import {
  assert,
  makeDraft,
  makeExercise,
  makeSession,
} from './storage-adapter-contract';

const sample = (id: string): Exercise =>
  makeExercise({ id: id as ExerciseId, canonicalName: id });
const SAMPLES = ['sample-a', 'sample-b', 'sample-c'].map(sample);
const ALL_SAMPLES = 'sample-a,sample-b,sample-c';

const naming = (id: string): DraftBlock[] => [
  {
    type: 'straightSets',
    exercises: [{ exerciseId: id as ExerciseId, notes: '', sets: [] }],
  } as unknown as DraftBlock,
];

const ids = (exercises: Exercise[]): string =>
  exercises
    .map((e) => e.id)
    .sort()
    .join();

/** What the folder's catalogue file really holds. */
async function inFolder(folder: FileSystemDirectoryHandle): Promise<string> {
  const text = await readText(folder, EXERCISES_FILE).catch(() => '[]');
  return ids(JSON.parse(text ?? '[]') as Exercise[]);
}

async function unsaved(storage: StoragePort): Promise<boolean> {
  const status = await storage.getStorageStatus();
  return status.kind === 'file-system' && status.unsavedChanges;
}

/** A first launch: no folder, and a dialog the user closes until `accept`. */
async function firstLaunch(
  openWithPicker: (
    pick: () => Promise<FileSystemDirectoryHandle>,
  ) => StoragePort,
  folder: FileSystemDirectoryHandle,
) {
  const dialog = { accept: false, opened: 0 };
  const storage = openWithPicker(() => {
    dialog.opened += 1;
    return dialog.accept
      ? Promise.resolve(folder)
      : Promise.reject(new DOMException('closed', 'AbortError'));
  });
  await storage.seedCatalogue(SAMPLES);
  return { storage, dialog };
}

export const FIRST_LAUNCH_SCENARIOS: RecoveryScenario[] = [
  {
    name: 'the samples are listed with no folder, no dialog and nothing unsaved',
    async run({ folder, openWithPicker }) {
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      assert(ids(await storage.listExercises()) === ALL_SAMPLES, 'not listed');
      assert(
        (await storage.getExercise('sample-a' as ExerciseId)) !== undefined,
        'not found by id',
      );
      assert(dialog.opened === 0, 'the dialog opened');
      assert(!(await unsaved(storage)), 'reported as unsaved');

      dialog.accept = true;
      await storage.reconfirmFileSystemAccess();
      assert((await inFolder(folder)) === ALL_SAMPLES, 'not stored');
    },
  },
  {
    name: 'the first save stores the samples in an empty folder',
    async run({ folder, open, openWithPicker }) {
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      dialog.accept = true;
      await storage.saveDraft(makeDraft({ blocks: naming('sample-b') }));
      assert((await inFolder(folder)) === ALL_SAMPLES, 'not stored');
      const later = open();
      await later.seedCatalogue([sample('other')]);
      assert(ids(await later.listExercises()) === ALL_SAMPLES, 'seeded twice');
    },
  },
  {
    name: 'a folder with its own exercises only gets the sample that is named',
    async run({ folder, open, openWithPicker }) {
      await open().saveExercise(sample('mine'));
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      // Entered before choosing the folder, so held in memory.
      await storage.saveDraft(makeDraft({ blocks: naming('sample-b') }));
      assert(await unsaved(storage), 'the draft should be unsaved');
      dialog.accept = true;
      await storage.reconfirmFileSystemAccess();
      assert(
        (await inFolder(folder)) === 'mine,sample-b',
        `holds: ${await inFolder(folder)}`,
      );
    },
  },
  {
    name: 'a sample used after its folder was opened comes with the save',
    async run({ folder, open, openWithPicker }) {
      await open().saveExercise(sample('mine'));
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      dialog.accept = true;
      await storage.saveDraft(makeDraft());
      assert((await inFolder(folder)) === 'mine', 'samples were added');
      await storage.saveSession(makeSession({ blocks: naming('sample-c') }));
      assert((await inFolder(folder)) === 'mine,sample-c', 'sample missing');
      await storage.saveDraft(makeDraft({ blocks: naming('sample-a') }));
      assert(
        (await inFolder(folder)) === 'mine,sample-a,sample-c',
        'the draft sample is missing',
      );
      assert(
        (await readText(folder, DRAFT_FILE))?.includes('sample-a') === true,
        'draft not saved',
      );
    },
  },
  {
    name: 'a folder with its own exercises only gets the samples changed before it',
    async run({ folder, open, openWithPicker }) {
      await open().saveExercise(sample('mine'));
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      await storage.saveExercise({
        ...sample('sample-a'),
        canonicalName: 'Renamed',
      });
      assert(await unsaved(storage), 'the edit should be unsaved');
      assert((await storage.listExercises()).length === 3, 'samples lost');
      dialog.accept = true;
      await storage.reconfirmFileSystemAccess();
      assert(
        (await inFolder(folder)) === 'mine,sample-a',
        `holds: ${await inFolder(folder)}`,
      );
    },
  },
  {
    name: 'samples edited, merged or deleted before the folder stay that way',
    async run({ folder, openWithPicker }) {
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      await storage.saveExercise({
        ...sample('sample-a'),
        canonicalName: 'Renamed',
      });
      await storage.mergeExercises(
        'sample-a' as ExerciseId,
        'sample-b' as ExerciseId,
      );
      await storage.deleteExerciseCascade('sample-c' as ExerciseId);
      dialog.accept = true;
      await storage.reconfirmFileSystemAccess();
      const stored = await storage.listExercises();
      assert(ids(stored) === 'sample-a', `lists: ${ids(stored)}`);
      assert(stored[0]!.canonicalName === 'Renamed', 'the edit was lost');
      assert((await inFolder(folder)) === 'sample-a', 'brought back');
    },
  },
  {
    name: 'deleting every sample before there is a folder leaves none',
    async run({ folder, openWithPicker }) {
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      for (const { id } of SAMPLES) await storage.deleteExerciseCascade(id);
      dialog.accept = true;
      await storage.reconfirmFileSystemAccess();
      assert((await storage.listExercises()).length === 0, 'brought back');
      assert((await inFolder(folder)) === '', 'brought back to the folder');
    },
  },
  {
    name: 'merging two samples can be the first save',
    async run({ folder, openWithPicker }) {
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      dialog.accept = true;
      await storage.mergeExercises(
        'sample-a' as ExerciseId,
        'sample-b' as ExerciseId,
      );
      assert((await inFolder(folder)) === 'sample-a,sample-c', 'not merged');
    },
  },
  {
    name: 'a backup restored into an empty folder adds no samples',
    async run({ folder, openWithPicker }) {
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      dialog.accept = true;
      await storage.importBulk({
        sessions: [makeSession()],
        exercises: [sample('mine')],
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });
      await storage.saveSession(makeSession({ id: 'next' as SessionId }));
      assert((await inFolder(folder)) === 'mine', 'samples added');
    },
  },
  {
    name: 'a backup restored before there is a folder takes the place of the samples (spec 021 FR-006)',
    async run({ folder, openWithPicker }) {
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      const [block] = naming('sample-b');
      const [entry] = block!.exercises;
      const blocks = [
        { ...block!, id: 'b', exercises: [{ ...entry!, id: 'e' }] },
      ];
      await storage.saveDraft(makeDraft({ blocks }));
      dialog.accept = true;
      await storage.importBulk({
        sessions: [],
        exercises: [sample('mine')],
        replacedExercises: SAMPLES.map(({ id }) => ({
          from: id,
          into: 'mine' as ExerciseId,
        })),
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });
      const named = (await storage.getDraft())?.blocks[0]?.exercises[0];
      assert(named?.exerciseId === 'mine', `draft: ${named?.exerciseId}`);
      await storage.saveSession(makeSession({ id: 'next' as SessionId }));
      assert(ids(await storage.listExercises()) === 'mine', 'still listed');
      assert(
        (await inFolder(folder)) === 'mine',
        `holds: ${await inFolder(folder)}`,
      );
    },
  },
  {
    name: 'deleting everything as the first save leaves one set of samples',
    async run({ folder, openWithPicker }) {
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      dialog.accept = true;
      await storage.resetToFreshInstall([sample('fresh')]);
      await storage.saveDraft(makeDraft());
      assert((await inFolder(folder)) === 'fresh', 'samples added');
    },
  },
  {
    name: 'samples that could not be written are still listed, then stored',
    async run({ folder, openWithPicker }) {
      const { storage, dialog } = await firstLaunch(openWithPicker, folder);
      dialog.accept = true;
      const original = FileSystemFileHandle.prototype.createWritable;
      FileSystemFileHandle.prototype.createWritable = function (options) {
        return this.name === EXERCISES_FILE
          ? Promise.reject(new DOMException('full', 'QuotaExceededError'))
          : original.call(this, options);
      };
      try {
        await storage.saveDraft(makeDraft()).catch(() => undefined);
        assert(
          ids(await storage.listExercises()) === ALL_SAMPLES,
          'not listed',
        );
      } finally {
        FileSystemFileHandle.prototype.createWritable = original;
      }
      await storage.saveDraft(makeDraft());
      assert((await inFolder(folder)) === ALL_SAMPLES, 'not stored');
    },
  },
  {
    name: 'a chosen folder gets samples at launch only if it has no exercises',
    async run({ folder, open }) {
      await open().seedCatalogue(SAMPLES);
      assert((await inFolder(folder)) === ALL_SAMPLES, 'empty: not stored');
      await open().seedCatalogue([sample('other')]);
      assert((await inFolder(folder)) === ALL_SAMPLES, 'seeded again');

      await writeText(folder, EXERCISES_FILE, '{"half');
      await open()
        .seedCatalogue(SAMPLES)
        .catch(() => undefined);
      assert(
        (await readText(folder, EXERCISES_FILE)) === '{"half',
        'the damaged catalogue changed',
      );
    },
  },
];
