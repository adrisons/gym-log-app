import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLoggingSession } from '@/application/logging/logging-store';
import { createDraft, addExerciseEntry } from '@/application/logging/draft';
import type { LoggingDraft } from '@/application/ports/storage-port';
import type { ExerciseId, SessionId } from '@/domain/ids';
import { InMemoryStorage } from '../../../support';

// spec 023: this window's form, with another window writing the same storage.
const session = () => useLoggingSession.getState();
const mine = 'mine' as ExerciseId;
const theirs = 'theirs' as ExerciseId;
const exercises = (draft: LoggingDraft | undefined) =>
  draft?.blocks.flatMap((b) => b.exercises.map((e) => e.exerciseId));

/** What the other window does to the stored draft. */
async function otherWindowAdds(storage: InMemoryStorage, id = theirs) {
  const stored =
    (await storage.getDraft()) ?? createDraft('2026-01-01T10:00:00.000Z');
  const changed = {
    ...addExerciseEntry(stored, id),
    lastEditedAt: '2030-01-01T00:00:00.000Z',
  };
  await storage.saveDraft(changed);
  return changed;
}

describe('Two windows on the workout being logged (spec 023)', () => {
  let storage: InMemoryStorage;

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    storage = new InMemoryStorage();
    session().configure(storage);
    useLoggingSession.setState({
      draft: undefined,
      pendingDraft: undefined,
      saveFailure: undefined,
    });
    await session().initialize();
  });

  afterEach(() => vi.restoreAllMocks());

  it('says so instead of replacing a change made elsewhere, and writes nothing until a choice', async () => {
    await session().addExerciseEntry(mine);
    const other = await otherWindowAdds(storage);

    await session().addExerciseEntry(mine);
    expect(session().saveFailure).toMatchObject({
      action: 'conflict',
      elsewhere: 'changed',
    });
    await session().addExerciseEntry(mine);

    expect(await storage.getDraft()).toEqual(other);
    expect(exercises(session().draft)).toEqual([mine, mine, mine]);
  });

  it('keeps this window’s version when asked', async () => {
    await session().addExerciseEntry(mine);
    await otherWindowAdds(storage);
    await session().addExerciseEntry(mine);

    await session().keepFormDraft();

    expect(session().saveFailure).toBeUndefined();
    expect(exercises(await storage.getDraft())).toEqual([mine, mine]);
  });

  it('asks again if the other window goes on before the choice', async () => {
    await session().addExerciseEntry(mine);
    await otherWindowAdds(storage);
    await session().addExerciseEntry(mine);
    const newest = {
      ...(await storage.getDraft())!,
      lastEditedAt: '2031-01-01T00:00:00.000Z',
    };
    await storage.saveDraft(newest);

    await session().keepFormDraft();

    expect(session().saveFailure?.action).toBe('conflict');
    expect(await storage.getDraft()).toEqual(newest);
  });

  it('takes the other version when asked', async () => {
    await session().addExerciseEntry(mine);
    await otherWindowAdds(storage);
    await session().addExerciseEntry(mine);

    await session().takeStoredDraft();
    expect(exercises(session().draft)).toEqual([mine, theirs]);

    await session().addExerciseEntry(mine);
    expect(session().saveFailure).toBeUndefined();
    expect(exercises(await storage.getDraft())).toEqual([mine, theirs, mine]);
  });

  it('keeps another window’s own workout when this one starts typing', async () => {
    const other = await otherWindowAdds(storage);

    await session().addExerciseEntry(mine);

    expect(session().saveFailure?.elsewhere).toBe('replaced');
    expect(await storage.getDraft()).toEqual(other);
  });

  it('leaves another window’s workout alone when an empty form changes', async () => {
    const other = await otherWindowAdds(storage);

    await session().setSessionDateTime('2026-02-01T10:00:00.000Z');

    expect(session().saveFailure).toBeUndefined();
    expect(await storage.getDraft()).toEqual(other);
  });

  it('never writes over a workout logged elsewhere: keeping this one makes a new workout', async () => {
    await session().addExerciseEntry(mine);
    const stored = (await storage.getDraft())!;
    const logged = {
      id: stored.id as SessionId,
      dateTime: stored.dateTime,
      blocks: [],
      notes: 'logged elsewhere',
    };
    await storage.logDraft(logged);

    expect(await session().registerWorkout()).toBe(false);
    expect(session().saveFailure?.elsewhere).toBe('logged');
    expect(await storage.getSession(logged.id)).toEqual(logged);

    await session().keepFormDraft();
    expect(await session().registerWorkout()).toBe(true);
    const all = await storage.listSessions({ from: '2000', to: '2100' });
    expect(all).toHaveLength(2);
    expect(all).toContainEqual(logged);
  });

  it('does not bring back a workout discarded elsewhere without asking', async () => {
    await session().addExerciseEntry(mine);
    await storage.discardDraft();

    await session().addExerciseEntry(mine);

    expect(session().saveFailure?.elsewhere).toBe('discarded');
    expect(await storage.getDraft()).toBeUndefined();
    await session().takeStoredDraft();
    expect(exercises(session().draft)).toEqual([]);
  });

  it('recovers the pending workout as it is now, not as it was offered', async () => {
    await otherWindowAdds(storage);
    await session().initialize();
    const newest = {
      ...(await storage.getDraft())!,
      name: 'Gone on elsewhere',
      lastEditedAt: '2031-01-01T00:00:00.000Z',
    };
    await storage.saveDraft(newest);

    await session().recoverPendingDraft();

    expect(session().draft).toEqual(newest);
  });

  it('does not discard a pending workout changed elsewhere, and offers it again', async () => {
    await otherWindowAdds(storage);
    await session().initialize();
    const newest = {
      ...(await storage.getDraft())!,
      lastEditedAt: '2031-01-01T00:00:00.000Z',
    };
    await storage.saveDraft(newest);

    await session().discardPendingDraft();
    expect(await storage.getDraft()).toEqual(newest);
    expect(session().pendingDraft).toEqual(newest);
    expect(session().pendingDraftChanged).toBe(true);

    await session().discardPendingDraft();
    expect(await storage.getDraft()).toBeUndefined();
    expect(session().pendingDraft).toBeUndefined();
  });

  const squat = (id: ExerciseId, name: string, aliases: string[] = []) => ({
    id,
    canonicalName: name,
    aliases,
    defaultLoadType: 'weight' as const,
    defaultVolumeKind: 'reps' as const,
    trackEffort: false,
    unilateral: false,
    discipline: 'Strength' as const,
  });

  it('knows a workout was logged even once the other window started another', async () => {
    await session().addExerciseEntry(mine);
    const stored = (await storage.getDraft())!;
    const logged = {
      id: stored.id as SessionId,
      dateTime: stored.dateTime,
      blocks: [],
      notes: 'logged elsewhere',
    };
    await storage.logDraft(logged);
    await storage.saveDraft(
      addExerciseEntry(createDraft('2026-01-02T10:00:00.000Z'), theirs),
    );

    await session().addExerciseEntry(mine);
    expect(session().saveFailure?.elsewhere).toBe('logged');
    await session().keepFormDraft();
    await session().registerWorkout();

    expect(await storage.getSession(logged.id)).toEqual(logged);
  });

  it('sees an exercise merged elsewhere, and keeps naming one that exists', async () => {
    await storage.saveExercise(squat(mine, 'Squat'));
    await storage.saveExercise(squat(theirs, 'Back squat'));
    await session().initialize();
    await session().addExerciseEntry(mine);
    await storage.mergeExercises(theirs, mine);

    await session().addExerciseEntry(mine);
    expect(session().saveFailure?.action).toBe('conflict');
    // The catalogue read again meanwhile no longer has the merged one.
    await session().initialize();
    await session().keepFormDraft();

    expect(exercises(await storage.getDraft())).toEqual([theirs, theirs]);
    expect(await storage.listExercises()).toHaveLength(1);
  });

  it('stores again an exercise deleted elsewhere when this version is kept, even after reading the catalogue again', async () => {
    await storage.saveExercise(squat(mine, 'Squat'));
    await session().initialize();
    await session().addExerciseEntry(mine);
    await storage.deleteExerciseCascade(mine);
    await session().addExerciseEntry(mine);
    await session().initialize();

    await session().keepFormDraft();

    expect((await storage.getExercise(mine))?.canonicalName).toBe('Squat');
    expect(exercises(await storage.getDraft())).toEqual([mine, mine]);
  });

  it('asks nothing when this window merges or deletes an exercise', async () => {
    await storage.saveExercise(squat(mine, 'Squat'));
    await storage.saveExercise(squat(theirs, 'Back squat'));
    await session().initialize();
    await session().addExerciseEntry(mine);

    await session().mergeExercises(theirs, mine);
    await session().addExerciseEntry(theirs);
    expect(session().saveFailure).toBeUndefined();

    await session().deleteExerciseCascade(theirs, true, true);
    await session().setSessionDateTime('2026-03-01T10:00:00.000Z');
    await session().addBlock(undefined, 'straightSets');
    expect(session().saveFailure).toBeUndefined();
  });

  it('writes nothing of the dropped version once the other is taken', async () => {
    await session().addExerciseEntry(mine);
    const other = await otherWindowAdds(storage);
    await session().addExerciseEntry(mine);

    const taking = session().takeStoredDraft();
    const typed = session().addExerciseEntry(mine);
    await Promise.all([taking, typed]);

    expect(await storage.getDraft()).toEqual(other);
    expect(session().draft).toEqual(other);
  });

  it('says so when the pending workout was logged elsewhere before "Recover"', async () => {
    const offered = await otherWindowAdds(storage);
    await session().initialize();
    await storage.logDraft({
      id: offered.id as SessionId,
      dateTime: offered.dateTime,
      blocks: [],
      notes: '',
    });

    await session().recoverPendingDraft();

    expect(session().saveFailure?.elsewhere).toBe('logged');
    expect(await storage.getDraft()).toBeUndefined();
  });
});
