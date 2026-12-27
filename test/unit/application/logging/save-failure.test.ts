import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLoggingSession } from '@/application/logging/logging-store';
import { StorageError } from '@/application/errors';
import type { ExerciseId } from '@/domain/ids';
import { fileSystemStatus, InMemoryStorage } from '../../../support';

const session = () => useLoggingSession.getState();
const fails = (kind?: StorageError['kind']) => () =>
  Promise.reject(new StorageError('no', undefined, kind));

describe('Saving from the logging form (spec 014 FR-005/FR-006)', () => {
  let storage: InMemoryStorage;

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    storage = new InMemoryStorage();
    session().configure(storage);
    useLoggingSession.setState({ draft: undefined, pendingDraft: undefined });
    await session().initialize();
  });

  afterEach(() => vi.restoreAllMocks());

  it('keeps a change that could not be saved, says so, and saves it on retry', async () => {
    vi.spyOn(storage, 'saveDraft').mockImplementationOnce(
      fails('quota-exceeded'),
    );
    await session().addExerciseEntry('ex-1' as ExerciseId);

    expect(session().saveFailure).toEqual({
      action: 'change',
      outOfSpace: true,
    });
    expect(session().draft!.blocks[0]!.exercises).toHaveLength(1);
    expect(await storage.getDraft()).toBeUndefined();

    await session().retrySave();
    expect(session().saveFailure).toBeUndefined();
    expect((await storage.getDraft())?.blocks[0]?.exercises).toHaveLength(1);
  });

  it('lets the next change go through after a failure', async () => {
    vi.spyOn(storage, 'saveDraft').mockImplementationOnce(fails());
    await session().addExerciseEntry('ex-1' as ExerciseId);
    await session().addExerciseEntry('ex-2' as ExerciseId);

    expect(session().saveFailure).toBeUndefined();
    expect((await storage.getDraft())?.blocks[0]?.exercises).toHaveLength(2);
  });

  it('keeps the workout on the form when it cannot be logged', async () => {
    await session().addExerciseEntry('ex-1' as ExerciseId);
    const draft = session().draft;
    vi.spyOn(storage, 'saveSession').mockImplementationOnce(fails());

    await session().registerWorkout();
    expect(session().saveFailure).toEqual({
      action: 'workout',
      outOfSpace: false,
    });
    expect(session().draft).toBe(draft);
    expect(session().justRegisteredWorkout).toBe(false);

    await session().registerWorkout();
    expect(session().saveFailure).toBeUndefined();
    expect(session().justRegisteredWorkout).toBe(true);
  });

  it.each([
    { unsavedChanges: true, celebrated: false },
    { unsavedChanges: false, celebrated: true },
  ])(
    'reports a logged workout as saved only when it is on disk ($unsavedChanges → $celebrated)',
    async ({ unsavedChanges, celebrated }) => {
      storage.getStorageStatus = () =>
        Promise.resolve(fileSystemStatus({ unsavedChanges }));
      await session().addExerciseEntry('ex-1' as ExerciseId);
      await session().registerWorkout();

      expect(session().saveFailure).toBeUndefined();
      expect(session().justRegisteredWorkout).toBe(celebrated);
    },
  );

  it('never overwrites a stored draft the user has not decided about', async () => {
    await session().addExerciseEntry('ex-1' as ExerciseId);
    const stored = await storage.getDraft();
    useLoggingSession.setState({ draft: undefined });
    await session().initialize();
    expect(session().pendingDraft).toEqual(stored);

    await session().setSessionDateTime('2026-01-01T10:00:00.000Z');
    expect(await storage.getDraft()).toEqual(stored);
  });

  it('leaves a failed exercise creation to the dialog that asked for it', async () => {
    vi.spyOn(storage, 'changeExercises').mockImplementationOnce(
      fails('unreadable'),
    );
    await expect(
      session().createExercise({ canonicalName: 'Cable fly' }),
    ).rejects.toThrow(StorageError);
    expect(session().saveFailure).toBeUndefined();
    expect(session().exerciseFailure).toBeUndefined();
  });

  it('keeps an unsaved change, and its message, when the form opens again', async () => {
    await session().addExerciseEntry('ex-1' as ExerciseId);
    vi.spyOn(storage, 'saveDraft').mockImplementationOnce(fails());
    await session().addExerciseEntry('ex-2' as ExerciseId);

    await session().initialize();
    expect(session().draft!.blocks[0]!.exercises).toHaveLength(2);
    expect(session().pendingDraft).toBeUndefined();
    expect(session().saveFailure?.action).toBe('change');

    await session().retrySave();
    expect((await storage.getDraft())?.blocks[0]?.exercises).toHaveLength(2);
  });

  it('undoes the same exercise edit again after a failure', async () => {
    const before = await session().createExercise({ canonicalName: 'Row' });
    await session().renameExerciseWithCollisionCheck(before.id, 'Cable row');
    const after = session().catalogue.find(({ id }) => id === before.id)!;
    session().recordExerciseEdit({ before, after });
    vi.spyOn(storage, 'changeExercises').mockImplementationOnce(fails());

    await session().undoLast();
    expect(session().exerciseFailure?.action).toBe('exercise');
    await session().undoLast();
    expect(session().exerciseFailure).toBeUndefined();
    expect((await storage.getExercise(before.id))?.canonicalName).toBe('Row');
    expect(session().history).toHaveLength(0);
  });

  it('still says the workout is not saved after an exercise edit is undone', async () => {
    const before = await session().createExercise({ canonicalName: 'Row' });
    await session().renameExerciseWithCollisionCheck(before.id, 'Cable row');
    const after = session().catalogue.find(({ id }) => id === before.id)!;
    vi.spyOn(storage, 'saveDraft').mockImplementationOnce(fails());
    await session().addExerciseEntry(before.id);
    session().recordExerciseEdit({ before, after });

    await session().undoLast();
    expect(session().saveFailure?.action).toBe('change');
  });

  it('keeps a change whose save fails while the form is opening again', async () => {
    await session().addExerciseEntry('ex-1' as ExerciseId);
    let refuse = () => {};
    vi.spyOn(storage, 'saveDraft').mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          refuse = () => reject(new StorageError('no'));
        }),
    );
    const saving = session().addExerciseEntry('ex-2' as ExerciseId);
    const opening = session().initialize();
    await Promise.resolve();
    refuse();
    await Promise.all([saving, opening]);

    expect(session().draft!.blocks[0]!.exercises).toHaveLength(2);
    expect(session().saveFailure?.action).toBe('change');
  });

  it('keeps a failed deletion of the last block, and its undo, when the form opens again', async () => {
    await session().addExerciseEntry('ex-1' as ExerciseId);
    vi.spyOn(storage, 'discardDraft').mockImplementationOnce(fails());
    const block = session().draft!.blocks[0]!;
    await session().deleteExerciseEntry(block.id, block.exercises[0]!.id);
    expect(session().saveFailure?.action).toBe('change');

    await session().initialize();
    expect(session().pendingDraft).toBeUndefined();
    expect(session().saveFailure?.action).toBe('change');
    expect(session().history).not.toHaveLength(0);
  });

  it('forgets the form, failed changes included, when everything is deleted', async () => {
    vi.spyOn(storage, 'saveDraft').mockImplementationOnce(fails());
    await session().addExerciseEntry('ex-1' as ExerciseId);
    await session().replaceStored(() => storage.resetToFreshInstall([]));

    await session().initialize();
    expect(session().draft!.blocks[0]!.exercises).toHaveLength(0);
    expect(session().saveFailure).toBeUndefined();
    expect(session().history).toHaveLength(0);
  });

  it('says that a save is running until it ends', async () => {
    const saving = session().addExerciseEntry('ex-1' as ExerciseId);
    expect(session().savesRunning).toBe(1);
    await saving;
    expect(session().savesRunning).toBe(0);
  });

  it('offers the draft of a folder chosen with the form empty', async () => {
    const stored = { ...session().draft!, id: 'stored' };
    await storage.saveDraft({
      ...stored,
      blocks: [
        {
          id: 'b',
          type: 'straightSets',
          exercises: [
            { id: 'e', exerciseId: 'ex-1' as ExerciseId, notes: '', sets: [] },
          ],
        },
      ],
    });
    await session().reload();
    expect(session().pendingDraft?.id).toBe('stored');
  });

  it('keeps the workout being written, and finds the exercises, when the folder is chosen', async () => {
    await session().addExerciseEntry('ex-1' as ExerciseId);
    const { draft } = session();
    const other = new InMemoryStorage();
    await other.saveExercise(
      await session().createExercise({ canonicalName: 'Row' }),
    );
    session().configure(other);
    useLoggingSession.setState({ catalogue: [] });

    await session().reload();
    expect(session().draft).toBe(draft);
    expect(session().catalogue.map((e) => e.canonicalName)).toEqual(['Row']);
  });

  it('never saves again what was waiting when everything was deleted', async () => {
    await Promise.all([
      session().addExerciseEntry('ex-1' as ExerciseId),
      session().replaceStored(() => storage.resetToFreshInstall([])),
      session().addExerciseEntry('ex-1' as ExerciseId),
    ]);
    expect(await storage.getDraft()).toBeUndefined();
    expect(session().savesRunning).toBe(0);
  });

  it.each([
    ['keeps the form if nothing was deleted', false],
    ['forgets the form if the deletion will finish later', true],
  ])('%s', async (_name, finishesLater) => {
    await session().addExerciseEntry('ex-1' as ExerciseId);
    const error = new StorageError('no');
    error.finishesLater = finishesLater;
    await expect(
      session().replaceStored(() => Promise.reject(error)),
    ).rejects.toBe(error);
    expect(session().draft === undefined).toBe(finishesLater);
  });

  it('keeps an exercise created while the folder is read again', async () => {
    await session().addExerciseEntry('ex-1' as ExerciseId);
    let answer: (sessions: never[]) => void = () => {};
    vi.spyOn(storage, 'listSessions').mockReturnValueOnce(
      new Promise((resolve) => (answer = resolve)),
    );
    const reloading = session().reload();
    await storage.listExercises();
    await session().createExercise({ canonicalName: 'Row' });
    answer([]);
    await reloading;
    expect(session().catalogue.map((e) => e.canonicalName)).toContain('Row');
  });

  it.each([
    [
      'merge',
      () =>
        session().mergeExercises('ex-2' as ExerciseId, 'ex-1' as ExerciseId),
      ['ex-2'],
    ],
    [
      'delete',
      () => session().deleteExerciseCascade('ex-1' as ExerciseId, true, true),
      [],
    ],
  ])(
    'goes on as if a %s that finishes later were done',
    async (_n, change, left) => {
      await session().addExerciseEntry('ex-1' as ExerciseId);
      const error = new StorageError('no');
      error.finishesLater = true;
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(storage, 'mergeExercises').mockRejectedValueOnce(error);
      vi.spyOn(storage, 'deleteExerciseCascade').mockRejectedValueOnce(error);
      await change();
      expect(
        session().draft!.blocks.flatMap((b) =>
          b.exercises.map((e) => e.exerciseId),
        ),
      ).toEqual(left);
      expect(session().history).toHaveLength(0);
    },
  );

  it('says that nothing was logged if the form changed first', async () => {
    await session().addExerciseEntry('ex-1' as ExerciseId);
    const editing = session().renameSession('Legs');
    const logging = session().registerWorkout();
    await session().renameSession('Push');
    await editing;
    expect(await logging).toBe(false);
    expect(session().draft?.name).toBe('Push');
    expect(await session().registerWorkout()).toBe(true);
  });

  it('shows the newest read of the history, whichever ends last', async () => {
    await session().addExerciseEntry('ex-1' as ExerciseId);
    const answers: ((sessions: never[]) => void)[] = [];
    vi.spyOn(storage, 'listSessions').mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    const reloads = [session().reload(), session().reload()];
    answers[1]!(['new'] as never[]);
    await reloads[1];
    answers[0]!(['old'] as never[]);
    await reloads[0];
    expect(session().sessions).toEqual(['new']);
  });

  it('says that an exercise is being saved until it ends, or fails', async () => {
    const creating = session().createExercise({ canonicalName: 'Row' });
    expect(session().savesRunning).toBe(1);
    await creating;
    expect(session().savesRunning).toBe(0);
    vi.spyOn(storage, 'changeExercises').mockRejectedValueOnce(new Error('no'));
    await expect(
      session().createExercise({ canonicalName: 'Dip' }),
    ).rejects.toThrow('no');
    expect(session().savesRunning).toBe(0);
  });
});
