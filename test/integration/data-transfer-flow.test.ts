import { describe, expect, it } from 'vitest';
import { createHarness } from '../support';
import { buildSeedCatalogue } from '../../src/application/catalogue/seed-exercises';
import { buildExportFile } from '../../src/application/data-transfer/export-file';
import { prepareImport } from '../../src/application/data-transfer/apply-import';
import { FULL_RANGE } from '../../src/application/date-range';
import { createSession } from '../../src/domain/session';
import { createSet } from '../../src/domain/set';
import { createLoad } from '../../src/domain/load';
import { createVolume } from '../../src/domain/volume';
import type { Exercise } from '../../src/domain/exercise';
import type { ExerciseId, SessionId } from '../../src/domain/ids';
import type { Settings } from '../../src/application/ports/settings';
import type { LoggingDraft } from '../../src/application/ports/logging-draft';
import type { StoragePort } from '../../src/application/ports/storage-port';

// spec.md User Story 2 Independent Test / SC-001 / SC-005: a file produced
// by US1 (export), imported into a second, independent installation,
// matches the source after confirming the preview — including Settings and
// the in-progress draft, not just sessions/exercises — and importing the
// same file twice in a row is idempotent.

function makeExercise(overrides: Partial<Exercise> = {}): Exercise {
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

const settings: Settings = {
  defaultUnit: 'lb',
  quickIncrements: { durationSeconds: 15, distanceMetres: 100 },
  theme: 'dark',
  firstDayOfWeek: 'sunday',
};

const draft: LoggingDraft = {
  id: 'draft-1',
  dateTime: '2026-09-12T09:00:00.000Z',
  notes: 'in progress',
  blocks: [],
  lastEditedAt: '2026-09-12T09:05:00.000Z',
};

describe('Data transfer flow: export from one install, import into another (US2 Independent Test)', () => {
  it('sessions, exercises, settings, and the draft all match after import (SC-001)', async () => {
    const source = createHarness();
    const exercise = makeExercise();
    await source.storage.saveExercise(exercise);
    await source.storage.saveSession(
      createSession({
        id: 'sess-1' as SessionId,
        dateTime: '2026-09-10T18:00:00.000Z',
        notes: 'leg day',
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
      }),
    );
    await source.storage.saveSettings(settings);
    await source.storage.saveDraft(draft);

    const file = buildExportFile({
      sessions: await source.storage.listSessions(FULL_RANGE),
      exercises: await source.storage.listExercises(),
      settings: await source.storage.getSettings(),
      loggingDraft: await source.storage.getDraft(),
    });
    const content = JSON.stringify(file);

    const destination = createHarness();
    const result = await prepareImport(destination.storage, content);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    await result.prepared.commit([]);

    const [
      importedSessions,
      importedExercises,
      importedSettings,
      importedDraft,
    ] = await Promise.all([
      destination.storage.listSessions(FULL_RANGE),
      destination.storage.listExercises(),
      destination.storage.getSettings(),
      destination.storage.getDraft(),
    ]);

    expect(importedSessions).toEqual(
      await source.storage.listSessions(FULL_RANGE),
    );
    expect(importedExercises).toEqual([exercise]);
    expect(importedSettings).toEqual(settings);
    expect(importedDraft).toEqual(draft);
  });

  describe('restoring a backup on another device (spec 020 FR-005)', () => {
    const log = (storage: StoragePort, id: string, exerciseId: ExerciseId) =>
      storage.saveSession(
        createSession({
          id: id as SessionId,
          dateTime: '2026-09-10T18:00:00.000Z',
          notes: '',
          blocks: [
            {
              type: 'straightSets',
              exercises: [{ exerciseId, notes: '', sets: [] }],
            },
          ],
        }),
      );
    const idOf = async (storage: StoragePort, name: string) =>
      (await storage.listExercises()).find((e) => e.canonicalName === name)!.id;

    async function twoDevices() {
      const [old, fresh] = [createHarness(), createHarness()];
      await old.storage.resetToFreshInstall(buildSeedCatalogue());
      await fresh.storage.resetToFreshInstall(buildSeedCatalogue());
      await log(old.storage, 'old', await idOf(old.storage, 'Bench Press'));
      return { old: old.storage, fresh: fresh.storage };
    }

    async function prepare(from: StoragePort, to: StoragePort) {
      const file = buildExportFile({
        sessions: await from.listSessions(FULL_RANGE),
        exercises: await from.listExercises(),
        settings: undefined,
        loggingDraft: undefined,
      });
      const result = await prepareImport(to, JSON.stringify(file));
      if (!result.ok) throw new Error(result.message);
      return result.prepared;
    }

    it('leaves the 12 sample exercises, not 24', async () => {
      const { old, fresh } = await twoDevices();
      const { preview, commit } = await prepare(old, fresh);
      expect(preview.duplicates.unused).toHaveLength(12);
      expect(preview.duplicates.used).toEqual([]);

      await commit(preview.duplicates.unused);
      expect(await fresh.listExercises()).toEqual(await old.listExercises());
    });

    it('asks about one used on both, and merging it joins its workouts', async () => {
      const { old, fresh } = await twoDevices();
      const local = await idOf(fresh, 'Bench Press');
      await log(fresh, 'new', local);
      const { preview, commit } = await prepare(old, fresh);
      const { unused, used } = preview.duplicates;
      expect(unused).toHaveLength(11);
      expect(used).toEqual([
        {
          name: 'Bench Press',
          from: local,
          into: await idOf(old, 'Bench Press'),
        },
      ]);

      await commit([...unused, ...used]);
      expect(await fresh.listExercises()).toHaveLength(12);
      const named = (await fresh.listSessions(FULL_RANGE)).map(
        (session) => session.blocks[0]?.exercises[0]?.exerciseId,
      );
      expect(named).toEqual([used[0]!.into, used[0]!.into]);
    });
  });

  it('importing the same file twice in a row is idempotent (SC-005)', async () => {
    const source = createHarness();
    const exercise = makeExercise();
    await source.storage.saveExercise(exercise);

    const file = buildExportFile({
      sessions: [],
      exercises: await source.storage.listExercises(),
      settings: undefined,
      loggingDraft: undefined,
    });
    const content = JSON.stringify(file);

    const destination = createHarness();

    const first = await prepareImport(destination.storage, content);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await first.prepared.commit([]);

    const second = await prepareImport(destination.storage, content);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    await second.prepared.commit([]);

    expect(await destination.storage.listExercises()).toEqual([exercise]);
  });
});
