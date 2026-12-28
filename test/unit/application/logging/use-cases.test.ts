import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryStorage } from '../../../support';
import {
  openLoggingForm,
  discardDraft,
  registerWorkout,
  searchExercises,
  createExercise,
  suggestFreeTextLoads,
  editExercise,
  restoreExercise,
  mergeExercises,
  deleteExerciseCascade,
} from '@/application/logging/use-cases';
import { StorageError } from '@/application/errors';
import { ExerciseDeleteConfirmationRequiredError } from '@/domain/errors';
import { createDraft, addBlock } from '@/application/logging/draft';
import type { Exercise } from '@/domain/exercise';
import type { Session } from '@/domain/session';
import type { ExerciseId, SessionId } from '@/domain/ids';

// Foundational: openLoggingForm/discardDraft/registerWorkout.
// searchExercises/createExercise are US1. Every other use case in this
// file is added by later phases (US3/US2/US4) — see tasks.md.

describe('openLoggingForm (FR-001, FR-024, FR-028; ADR-0009)', () => {
  let storage: InMemoryStorage;

  beforeEach(() => {
    storage = new InMemoryStorage();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns a brand-new, unpersisted draft and no pending draft when none is stored', async () => {
    vi.setSystemTime(new Date('2026-09-11T09:00:00.000Z'));
    const { draft, pendingDraft } = await openLoggingForm(storage);
    // ADR-0011: a brand-new draft always starts with one empty block.
    expect(draft.blocks).toHaveLength(1);
    expect(draft.blocks[0]).toMatchObject({
      type: 'straightSets',
      exercises: [],
    });
    expect(pendingDraft).toBeUndefined();
    expect(await storage.getDraft()).toBeUndefined(); // never persisted by this call
    expect(
      await storage.listSessions({ from: '2000-01-01', to: '2100-01-01' }),
    ).toEqual([]);
  });

  it('offers a stored draft as pendingDraft without loading it into the active draft', async () => {
    vi.setSystemTime(new Date('2026-09-11T09:00:00.000Z'));
    const existing = addBlock(
      createDraft('2026-09-11T08:00:00.000Z'),
      undefined,
      'straightSets',
    );
    await storage.saveDraft(existing);

    const { draft, pendingDraft } = await openLoggingForm(storage);

    expect(draft.id).not.toBe(existing.id);
    // ADR-0011: a brand-new active draft always starts with one empty
    // block of its own, regardless of what the offered `pendingDraft` has.
    expect(draft.blocks).toHaveLength(1);
    expect(draft.blocks[0]).toMatchObject({
      type: 'straightSets',
      exercises: [],
    });
    expect(pendingDraft).toEqual(existing);
    expect(await storage.getDraft()).toEqual(existing); // untouched by this call
  });

  it('never promotes a stored draft to a Session, regardless of how old it is', async () => {
    const old = addBlock(
      createDraft('2020-01-01T00:00:00.000Z'),
      undefined,
      'straightSets',
    );
    await storage.saveDraft(old);

    vi.setSystemTime(new Date('2026-09-11T09:00:00.000Z'));
    const { pendingDraft } = await openLoggingForm(storage);

    expect(pendingDraft).toEqual(old);
    expect(
      await storage.listSessions({ from: '2000-01-01', to: '2100-01-01' }),
    ).toEqual([]);
  });
});

describe('discardDraft (FR-024, FR-028, Acceptance Scenario 3)', () => {
  it('clears the stored draft', async () => {
    const storage = new InMemoryStorage();
    const existing = addBlock(
      createDraft(new Date().toISOString()),
      undefined,
      'straightSets',
    );
    await storage.saveDraft(existing);

    await discardDraft(storage);

    expect(await storage.getDraft()).toBeUndefined();
  });
});

describe('registerWorkout (FR-027; ADR-0009)', () => {
  it('converts the draft to a Session, clears the stored draft, and returns a fresh unpersisted draft', async () => {
    const storage = new InMemoryStorage();
    const draft = addBlock(
      createDraft('2026-09-11T08:00:00.000Z'),
      undefined,
      'straightSets',
    );
    await storage.saveDraft(draft); // simulates the active draft already having been persisted

    const result = await registerWorkout(storage, draft);

    expect(result.session.dateTime).toBe(draft.dateTime);
    expect(result.draft.id).not.toBe(draft.id);
    // ADR-0011: the fresh draft handed back starts with one empty block.
    expect(result.draft.blocks).toHaveLength(1);
    expect(result.draft.blocks[0]).toMatchObject({
      type: 'straightSets',
      exercises: [],
    });
    expect(await storage.getDraft()).toBeUndefined();
    const sessions = await storage.listSessions({
      from: '2000-01-01',
      to: '2100-01-01',
    });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.id).toBe(result.session.id);
  });

  it('clears a stored draft even if it is not the one being registered', async () => {
    const storage = new InMemoryStorage();
    const stored = addBlock(
      createDraft('2026-01-01T00:00:00.000Z'),
      undefined,
      'straightSets',
    );
    await storage.saveDraft(stored);
    const active = addBlock(
      createDraft('2026-09-11T08:00:00.000Z'),
      undefined,
      'straightSets',
    );

    await registerWorkout(storage, active);

    expect(await storage.getDraft()).toBeUndefined();
  });

  it('is retry-safe: calling it twice on the same draft upserts one Session, never two (Copilot review, PR #25)', async () => {
    const storage = new InMemoryStorage();
    const draft = addBlock(
      createDraft('2026-09-11T08:00:00.000Z'),
      undefined,
      'straightSets',
    );

    // Simulates a `discardDraft` failure on the first attempt: the caller
    // sees a rejection and the same `draft` is registered again.
    const first = await registerWorkout(storage, draft);
    const second = await registerWorkout(storage, draft);

    expect(second.session.id).toBe(first.session.id);
    const sessions = await storage.listSessions({
      from: '2000-01-01',
      to: '2100-01-01',
    });
    expect(sessions).toHaveLength(1);
  });
});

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

describe('searchExercises (FR-002, FR-016, SC-004)', () => {
  it('ranks an exact/alias match first and tolerates a typo, in the top 3', () => {
    const catalogue = [
      makeExercise({
        id: 'ex-squat' as ExerciseId,
        canonicalName: 'Barbell squat',
      }),
      makeExercise({
        id: 'ex-bench' as ExerciseId,
        canonicalName: 'Bench press',
      }),
      makeExercise({
        id: 'ex-row' as ExerciseId,
        canonicalName: 'Barbell row',
      }),
    ];

    const results = searchExercises('squta', catalogue, []);

    expect(results.slice(0, 3).map((e) => e.id)).toContain('ex-squat');
  });

  it('with an empty query, orders by most-used then most-recently-used, computed from the given sessions (Acceptance Scenario US1-5)', () => {
    const oftenUsed = makeExercise({
      id: 'ex-often' as ExerciseId,
      canonicalName: 'Often used',
    });
    const rarelyUsed = makeExercise({
      id: 'ex-rare' as ExerciseId,
      canonicalName: 'Rarely used',
    });
    const neverUsed = makeExercise({
      id: 'ex-never' as ExerciseId,
      canonicalName: 'Never used (seeded)',
    });
    const catalogue = [neverUsed, rarelyUsed, oftenUsed];

    const sessions: Session[] = [
      {
        id: 's1' as SessionId,
        dateTime: '2026-09-01T00:00:00.000Z',
        notes: '',
        blocks: [
          {
            type: 'straightSets',
            exercises: [
              {
                exerciseId: oftenUsed.id,
                notes: '',
                sets: [
                  {
                    load: { kind: 'none' },
                    volume: { kind: 'reps', count: 5 },
                    setKind: 'working',
                    completed: true,
                  },
                  {
                    load: { kind: 'none' },
                    volume: { kind: 'reps', count: 5 },
                    setKind: 'working',
                    completed: true,
                  },
                ],
              },
              {
                exerciseId: rarelyUsed.id,
                notes: '',
                sets: [
                  {
                    load: { kind: 'none' },
                    volume: { kind: 'reps', count: 5 },
                    setKind: 'working',
                    completed: true,
                  },
                ],
              },
            ],
          },
        ],
      },
    ];

    const results = searchExercises('', catalogue, sessions);

    expect(results.map((e) => e.id)).toEqual([
      'ex-often',
      'ex-rare',
      'ex-never',
    ]);
  });

  it('caps a non-empty query at 3 results even when more exercises match', () => {
    const catalogue = [
      makeExercise({ id: 'ex-1' as ExerciseId, canonicalName: 'Squat 1' }),
      makeExercise({ id: 'ex-2' as ExerciseId, canonicalName: 'Squat 2' }),
      makeExercise({ id: 'ex-3' as ExerciseId, canonicalName: 'Squat 3' }),
      makeExercise({ id: 'ex-4' as ExerciseId, canonicalName: 'Squat 4' }),
      makeExercise({ id: 'ex-5' as ExerciseId, canonicalName: 'Squat 5' }),
    ];

    const results = searchExercises('squat', catalogue, []);

    expect(results).toHaveLength(3);
  });

  it('with an empty query, excludes exercises already in excludeIds (already added to the session being built)', () => {
    const oftenUsed = makeExercise({
      id: 'ex-often' as ExerciseId,
      canonicalName: 'Often used',
    });
    const rarelyUsed = makeExercise({
      id: 'ex-rare' as ExerciseId,
      canonicalName: 'Rarely used',
    });
    const neverUsed = makeExercise({
      id: 'ex-never' as ExerciseId,
      canonicalName: 'Never used (seeded)',
    });
    const catalogue = [neverUsed, rarelyUsed, oftenUsed];

    const results = searchExercises(
      '',
      catalogue,
      [],
      [oftenUsed.id, rarelyUsed.id],
    );

    expect(results.map((e) => e.id)).toEqual(['ex-never']);
  });

  it('a non-empty query ignores excludeIds — a search hit may be re-added deliberately', () => {
    const squat = makeExercise({
      id: 'ex-squat' as ExerciseId,
      canonicalName: 'Barbell squat',
    });
    const catalogue = [squat];

    const results = searchExercises('squat', catalogue, [], [squat.id]);

    expect(results.map((e) => e.id)).toEqual(['ex-squat']);
  });
});

describe('createExercise (FR-002, FR-015)', () => {
  it('records when the exercise was created (ADR-0038)', async () => {
    const storage = new InMemoryStorage();
    const [exercise] = await createExercise(storage, { canonicalName: 'Sled' });
    expect(Date.parse(exercise.createdAt!)).not.toBeNaN();
  });

  it('saves a new Exercise with a fresh id and returns it', async () => {
    const storage = new InMemoryStorage();
    const [exercise] = await createExercise(storage, {
      canonicalName: 'Hip thrust',
    });

    expect(exercise.canonicalName).toBe('Hip thrust');
    expect(exercise.discipline).toBe('Strength');
    expect(await storage.getExercise(exercise.id)).toEqual(exercise);
  });

  it('defaults the set-entry template to Weight + Reps, effort untracked (ADR-0006)', async () => {
    const storage = new InMemoryStorage();
    const [exercise] = await createExercise(storage, {
      canonicalName: 'Hip thrust',
    });

    expect(exercise.defaultLoadType).toBe('weight');
    expect(exercise.defaultVolumeKind).toBe('reps');
    expect(exercise.trackEffort).toBe(false);
  });
});

describe('editExercise, the template (ADR-0006)', () => {
  it("updates the exercise's load type, volume kind and trackEffort", async () => {
    const storage = new InMemoryStorage();
    const [exercise] = await createExercise(storage, {
      canonicalName: 'Plank',
    });

    await editExercise(storage, exercise.id, {
      defaultLoadType: 'none',
      defaultVolumeKind: 'duration',
      trackEffort: true,
    });

    const updated = await storage.getExercise(exercise.id);
    expect(updated?.defaultLoadType).toBe('none');
    expect(updated?.defaultVolumeKind).toBe('duration');
    expect(updated?.trackEffort).toBe(true);
  });

  it('rejects when the exercise is gone', async () => {
    const storage = new InMemoryStorage();

    await expect(
      editExercise(storage, 'missing' as ExerciseId, { trackEffort: false }),
    ).rejects.toThrow(StorageError);
  });
});

describe('suggestFreeTextLoads (FR-012)', () => {
  it('returns the distinct free-text values previously recorded for that exercise, most-recent-first', () => {
    const exerciseId = 'ex-1' as ExerciseId;
    const sessions: Session[] = [
      {
        id: 's1' as SessionId,
        dateTime: '2026-09-01T00:00:00.000Z',
        notes: '',
        blocks: [
          {
            type: 'straightSets',
            exercises: [
              {
                exerciseId,
                notes: '',
                sets: [
                  {
                    load: { kind: 'freeText', text: 'Setting 4' },
                    setKind: 'working',
                    completed: true,
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 's2' as SessionId,
        dateTime: '2026-09-05T00:00:00.000Z',
        notes: '',
        blocks: [
          {
            type: 'straightSets',
            exercises: [
              {
                exerciseId,
                notes: '',
                sets: [
                  {
                    load: { kind: 'freeText', text: 'Setting 6' },
                    setKind: 'working',
                    completed: true,
                  },
                  {
                    load: { kind: 'freeText', text: 'Setting 4' },
                    setKind: 'working',
                    completed: true,
                  },
                ],
              },
            ],
          },
        ],
      },
    ];

    expect(suggestFreeTextLoads(exerciseId, sessions)).toEqual([
      'Setting 6',
      'Setting 4',
    ]);
  });
});

describe('editExercise, the name (FR-020, FR-022)', () => {
  it('renames cleanly when the new name is unused', async () => {
    const storage = new InMemoryStorage();
    const [exercise] = await createExercise(storage, {
      canonicalName: 'Glute bridge',
    });

    const result = await editExercise(storage, exercise.id, {
      canonicalName: 'Hip thrust',
    });

    expect(result.status).toBe('saved');
    expect((await storage.getExercise(exercise.id))?.canonicalName).toBe(
      'Hip thrust',
    );
  });

  it('saves nothing at all when the name is taken', async () => {
    const storage = new InMemoryStorage();
    const [target] = await createExercise(storage, { canonicalName: 'Squat' });
    await createExercise(storage, { canonicalName: 'Row' });
    await editExercise(storage, target.id, {
      canonicalName: 'Row',
      trackEffort: true,
    });
    expect(await storage.getExercise(target.id)).toEqual(target);
  });

  it('keeps what was changed elsewhere, when saving and when undoing', async () => {
    const storage = new InMemoryStorage();
    const [{ id }] = await createExercise(storage, { canonicalName: 'Squat' });
    await editExercise(storage, id, { canonicalName: 'Back squat' });
    const result = await editExercise(storage, id, { trackEffort: true });
    expect(await storage.getExercise(id)).toMatchObject({
      canonicalName: 'Back squat',
      trackEffort: true,
    });
    if (result.status !== 'saved') throw new Error('unreachable');
    await editExercise(storage, id, { defaultLoadType: 'none' });
    await restoreExercise(storage, result.edit);
    expect(await storage.getExercise(id)).toMatchObject({
      canonicalName: 'Back squat',
      trackEffort: false,
      defaultLoadType: 'none',
    });
  });

  it('returns a collision, without renaming, case/accent-insensitively (Acceptance Scenario US4-3)', async () => {
    const storage = new InMemoryStorage();
    const [target] = await createExercise(storage, {
      canonicalName: 'Glute bridge',
    });
    await createExercise(storage, { canonicalName: 'Hip Thrúst' });

    const result = await editExercise(storage, target.id, {
      canonicalName: 'hip thrust',
    });

    expect(result.status).toBe('collision');
    expect((await storage.getExercise(target.id))?.canonicalName).toBe(
      'Glute bridge',
    );
  });

  it('detects a collision against an alias too', async () => {
    const storage = new InMemoryStorage();
    const [target] = await createExercise(storage, { canonicalName: 'Squat' });
    const [other] = await createExercise(storage, { canonicalName: 'Row' });
    await storage.saveExercise({ ...other, aliases: ['Bent-over row'] });

    const result = await editExercise(storage, target.id, {
      canonicalName: 'Bent-over row',
    });

    expect(result.status).toBe('collision');
  });
});

describe('mergeExercises (FR-017, FR-019)', () => {
  it('delegates to StoragePort.mergeExercises', async () => {
    const storage = new InMemoryStorage();
    const [survivor] = await createExercise(storage, {
      canonicalName: 'Squat',
    });
    const [loser] = await createExercise(storage, { canonicalName: 'Squats' });

    await mergeExercises(storage, survivor.id, loser.id);

    expect(await storage.getExercise(loser.id)).toBeUndefined();
    expect((await storage.getExercise(survivor.id))?.aliases).toContain(
      'Squats',
    );
  });

  it('surfaces the port rejection for identical/nonexistent ids unchanged', async () => {
    const storage = new InMemoryStorage();
    const [exercise] = await createExercise(storage, {
      canonicalName: 'Squat',
    });

    await expect(
      mergeExercises(storage, exercise.id, exercise.id),
    ).rejects.toThrow(StorageError);
  });
});

describe('deleteExerciseCascade (FR-018)', () => {
  it('throws ExerciseDeleteConfirmationRequiredError, without calling the port, when history exists and unconfirmed', async () => {
    const storage = new InMemoryStorage();
    const [exercise] = await createExercise(storage, {
      canonicalName: 'Squat',
    });

    await expect(
      deleteExerciseCascade(storage, exercise.id, true, false),
    ).rejects.toThrow(ExerciseDeleteConfirmationRequiredError);
    expect(await storage.getExercise(exercise.id)).toEqual(exercise);
  });

  it('calls StoragePort.deleteExerciseCascade when confirmed', async () => {
    const storage = new InMemoryStorage();
    const [exercise] = await createExercise(storage, {
      canonicalName: 'Squat',
    });

    await deleteExerciseCascade(storage, exercise.id, true, true);

    expect(await storage.getExercise(exercise.id)).toBeUndefined();
  });

  it('calls StoragePort.deleteExerciseCascade when there is no history, without needing confirmation', async () => {
    const storage = new InMemoryStorage();
    const [exercise] = await createExercise(storage, {
      canonicalName: 'Squat',
    });

    await deleteExerciseCascade(storage, exercise.id, false, false);

    expect(await storage.getExercise(exercise.id)).toBeUndefined();
  });
});
