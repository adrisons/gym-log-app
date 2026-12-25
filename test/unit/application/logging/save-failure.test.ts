import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLoggingSession } from '@/application/logging/logging-store';
import { StorageError } from '@/application/errors';
import type { ExerciseId } from '@/domain/ids';
import { fileSystemStatus, InMemoryStorage } from '../../../support';

const session = () => useLoggingSession.getState();
const fails = (kind?: StorageError['kind']) => () =>
  Promise.reject(new StorageError('no', undefined, kind));

describe('Saving from the logging form (spec 012 FR-005/FR-006)', () => {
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

  it('says so when an exercise cannot be created', async () => {
    vi.spyOn(storage, 'saveExercise').mockImplementationOnce(
      fails('unreadable'),
    );
    await expect(
      session().createExercise({ canonicalName: 'Cable fly' }),
    ).rejects.toThrow(StorageError);
    expect(session().saveFailure?.action).toBe('exercise');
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
    session().recordExerciseEdit(before);
    vi.spyOn(storage, 'saveExercise').mockImplementationOnce(fails());

    await session().undoLast();
    expect(session().saveFailure?.action).toBe('exercise');
    await session().undoLast();
    expect((await storage.getExercise(before.id))?.canonicalName).toBe('Row');
    expect(session().history).toHaveLength(0);
  });
});
