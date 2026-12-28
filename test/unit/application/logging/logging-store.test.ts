import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryStorage } from '../../../support';
import { repointReplaced } from '@/application/logging/exercise-references';
import { useLoggingSession } from '@/application/logging/logging-store';
import { StorageError } from '@/application/errors';
import { createExercise } from '@/application/logging/use-cases';
import type { ExerciseId } from '@/domain/ids';

// Foundational: `initialize` only. Undo-stack behavior (T062) is US2's.

describe('useLoggingSession (research.md §5)', () => {
  it('starts with no draft and an empty undo stack', () => {
    const state = useLoggingSession.getState();
    expect(state.draft).toBeUndefined();
    expect(state.undoStack).toEqual([]);
  });

  it('initialize populates draft from openLoggingForm, once configured with a storage', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    const state = useLoggingSession.getState();
    expect(state.draft).toBeDefined();
    // ADR-0011: a brand-new draft always starts with one empty block.
    expect(state.draft?.blocks).toHaveLength(1);
    expect(state.draft?.blocks[0]).toMatchObject({
      type: 'straightSets',
      exercises: [],
    });
  });

  it('does not clobber a draft mutated by a debounced commit while initialize() is still reading (Copilot review, PR #22)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;

    // Delay one of initialize()'s parallel reads so a concurrent commit —
    // simulating ADR-0007's debounce timer, deliberately not cancelled on
    // unmount — can land on `draft` while this (re-)initialize's own reads
    // are still in flight, as on a route remount before the previous
    // visit's pending commit has fired.
    let releaseRead = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseRead = resolve;
    });
    const originalListExercises = storage.listExercises.bind(storage);
    vi.spyOn(storage, 'listExercises').mockImplementation(async () => {
      await gate;
      return originalListExercises();
    });

    const initializePromise = useLoggingSession.getState().initialize();

    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    const committedSetId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets[0]!.id;

    releaseRead();
    await initializePromise;

    const finalSets =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets;
    expect(finalSets.map((s) => s.id)).toContain(committedSetId);
  });

  it("waits out a draft write already in flight before trusting its own storage read, even when nothing further mutates draft during initialize()'s own reads (Copilot review, PR #22)", async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;

    // Gate `saveDraft` itself (not a read) so the committed set is applied
    // to Zustand's `draft` optimistically — before initialize() even
    // starts — while its own persistence to storage is still pending, as
    // ADR-0007's debounce timer firing just before a route remount would.
    let releaseWrite = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    const originalSaveDraft = storage.saveDraft.bind(storage);
    vi.spyOn(storage, 'saveDraft').mockImplementation(async (draft) => {
      await gate;
      return originalSaveDraft(draft);
    });

    const addSetPromise = useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    const committedSetId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets[0]!.id;

    // initialize() starts while the write above is still gated — with no
    // further mutation during its own reads, only waiting out that
    // already-in-flight write (not the before/after identity check alone)
    // keeps its `openLoggingForm` read from racing storage.saveDraft and
    // returning the pre-write snapshot.
    const initializePromise = useLoggingSession.getState().initialize();

    releaseWrite();
    await addSetPromise;
    await initializePromise;

    // ADR-0009: re-`initialize()` always hands back a fresh, empty active
    // draft — the previously-active one (with the just-committed set) is
    // what it offers back as `pendingDraft` instead. The property under
    // test is unchanged: the write already in flight when `initialize()`
    // started must still be reflected somewhere, not silently lost to a
    // stale read.
    const finalSets =
      useLoggingSession.getState().pendingDraft!.blocks[0]!.exercises[0]!.sets;
    expect(finalSets.map((s) => s.id)).toContain(committedSetId);
  });

  it('a rejected draft write does not permanently break later initialize()/persistDraft calls (Copilot review, PR #22)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;

    const saveDraftSpy = vi
      .spyOn(storage, 'saveDraft')
      .mockImplementationOnce(() =>
        Promise.reject(new Error('simulated storage failure')),
      );

    // The failure is reported to the screen (spec 014 FR-006)...
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    expect(useLoggingSession.getState().saveFailure?.action).toBe('change');

    saveDraftSpy.mockRestore();

    // ...but the shared write queue itself must not stay poisoned by it —
    // otherwise every later persistDraft/initialize() call would await a
    // permanently rejected promise instead of the app's own next action.
    await expect(
      useLoggingSession.getState().initialize(),
    ).resolves.toBeUndefined();
    expect(useLoggingSession.getState().draft).toBeDefined();

    await expect(
      useLoggingSession.getState().addExerciseEntry('ex-2' as ExerciseId),
    ).resolves.toBeUndefined();
  });
});

describe('useLoggingSession undo stack (FR-004, FR-023)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('pushing an UndoEntry makes it available for 5000ms, then it expires', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addBlock('A', 'straightSets');
    // ADR-0011: `initialize()` already seeded one block, so the block just
    // added ('A') is the trailing one, not index 0.
    const blockId = useLoggingSession.getState().draft!.blocks.at(-1)!.id;

    await useLoggingSession.getState().deleteBlock(blockId);
    expect(useLoggingSession.getState().undoStack).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(5000);
    expect(useLoggingSession.getState().undoStack).toHaveLength(0);
  });

  it('undo before expiry restores the item and removes the entry', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addBlock('A', 'straightSets');
    const blockId = useLoggingSession.getState().draft!.blocks.at(-1)!.id;

    await useLoggingSession.getState().deleteBlock(blockId);
    // The seeded block (ADR-0011) remains — only 'A' was deleted.
    expect(useLoggingSession.getState().draft!.blocks).toHaveLength(1);

    await useLoggingSession.getState().undo(blockId);

    expect(useLoggingSession.getState().draft!.blocks).toHaveLength(2);
    expect(useLoggingSession.getState().undoStack).toEqual([]);
  });

  it('calling undo after expiry is a no-op', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addBlock('A', 'straightSets');
    const blockId = useLoggingSession.getState().draft!.blocks.at(-1)!.id;

    await useLoggingSession.getState().deleteBlock(blockId);
    await vi.advanceTimersByTimeAsync(5000);

    await useLoggingSession.getState().undo(blockId);

    // Only the seeded block (ADR-0011) remains — the expired undo never
    // brought 'A' back.
    expect(useLoggingSession.getState().draft!.blocks).toHaveLength(1);
  });

  it('two independent undo entries coexist: restoring the block does not resurrect an already-deleted set inside it', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const blockId = useLoggingSession.getState().draft!.blocks[0]!.id;
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 5 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    const setId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets[0]!.id;

    await useLoggingSession.getState().deleteSet(blockId, entryId, setId);
    await useLoggingSession.getState().deleteBlock(blockId);
    expect(useLoggingSession.getState().undoStack).toHaveLength(2);

    await useLoggingSession.getState().undo(blockId);

    const restoredEntry =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!;
    expect(restoredEntry.sets).toEqual([]);
    expect(useLoggingSession.getState().undoStack).toHaveLength(1);
  });
});

describe('useLoggingSession.addSet (ADR-0007 debounce / stale-block-id regression)', () => {
  it("resolves the entry's current block by id, not one the caller might have had in mind before a move", async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addBlock('A', 'straightSets');
    await useLoggingSession.getState().addBlock('B', 'straightSets');
    const blockA = useLoggingSession.getState().draft!.blocks[0]!.id;
    const blockB = useLoggingSession.getState().draft!.blocks[1]!.id;
    await useLoggingSession
      .getState()
      .addExerciseEntry('ex-1' as ExerciseId, blockA);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;

    // Simulates a commit that was scheduled while the entry lived in
    // block A, but only actually fires (this call) after the entry has
    // since been moved to block B — the exact ADR-0007 debounce-vs-move
    // race a fixed-at-schedule-time block id would get wrong.
    await useLoggingSession
      .getState()
      .moveExerciseAcrossBlocks(blockA, entryId, blockB);
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });

    const draft = useLoggingSession.getState().draft!;
    expect(draft.blocks[0]!.exercises).toHaveLength(0);
    expect(draft.blocks[1]!.exercises[0]!.sets).toHaveLength(1);
  });

  it('is a no-op when the entry no longer resolves to any block (deleted in the meantime)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const blockId = useLoggingSession.getState().draft!.blocks[0]!.id;
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;

    await useLoggingSession.getState().deleteExerciseEntry(blockId, entryId);

    await expect(
      useLoggingSession.getState().addSet(entryId, {
        volume: { kind: 'reps', count: 8 },
        load: { kind: 'none' },
        setKind: 'working',
      }),
    ).resolves.toBeUndefined();
  });

  it('does not set justRegisteredWorkout merely because a set was recorded (ADR-0009)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    expect(useLoggingSession.getState().justRegisteredWorkout).toBe(false);

    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });

    expect(useLoggingSession.getState().justRegisteredWorkout).toBe(false);
  });

  it('sets justRegisteredWorkout only once registerWorkout succeeds, and initialize() resets it', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });

    await useLoggingSession.getState().registerWorkout();
    expect(useLoggingSession.getState().justRegisteredWorkout).toBe(true);

    await useLoggingSession.getState().initialize();
    expect(useLoggingSession.getState().justRegisteredWorkout).toBe(false);
  });

  it('lastAddedSetId tracks whichever set was most recently committed, and resets on initialize() (PR #22 Copilot review — set-summary-enter animation scope)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    expect(useLoggingSession.getState().lastAddedSetId).toBeUndefined();

    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    const firstSetId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets[0]!.id;
    expect(useLoggingSession.getState().lastAddedSetId).toBe(firstSetId);

    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 5 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    const sets =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets;
    expect(sets).toHaveLength(2);
    // The marker moves to the newest set, not the one committed earlier.
    expect(useLoggingSession.getState().lastAddedSetId).toBe(sets[1]!.id);
    expect(useLoggingSession.getState().lastAddedSetId).not.toBe(firstSetId);

    await useLoggingSession.getState().initialize();
    expect(useLoggingSession.getState().lastAddedSetId).toBeUndefined();
  });

  it('clearLastAddedSetId resets the marker without touching the draft (Copilot review, PR #22)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    expect(useLoggingSession.getState().lastAddedSetId).toBeDefined();

    useLoggingSession.getState().clearLastAddedSetId();

    expect(useLoggingSession.getState().lastAddedSetId).toBeUndefined();
    expect(
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets,
    ).toHaveLength(1);
  });

  it('deleting the marked set clears lastAddedSetId, so undoing that same delete does not replay its entrance animation (Copilot review, PR #22)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const blockId = useLoggingSession.getState().draft!.blocks[0]!.id;
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    const setId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets[0]!.id;
    expect(useLoggingSession.getState().lastAddedSetId).toBe(setId);

    await useLoggingSession.getState().deleteSet(blockId, entryId, setId);
    expect(useLoggingSession.getState().lastAddedSetId).toBeUndefined();

    await useLoggingSession.getState().undo(setId);
    // The undo restores a set with the same id, but it is no longer the
    // one that was actually just logged — the marker must stay cleared.
    expect(
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets,
    ).toHaveLength(1);
    expect(useLoggingSession.getState().lastAddedSetId).toBeUndefined();
  });

  it('deleting an unrelated set leaves lastAddedSetId pointing at the still-present marked set', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const blockId = useLoggingSession.getState().draft!.blocks[0]!.id;
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    const firstSetId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 5 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    const secondSetId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets[1]!.id;
    expect(useLoggingSession.getState().lastAddedSetId).toBe(secondSetId);

    await useLoggingSession.getState().deleteSet(blockId, entryId, firstSetId);

    expect(useLoggingSession.getState().lastAddedSetId).toBe(secondSetId);
  });

  it('clearJustRegisteredWorkout resets the flag without touching anything else', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    await useLoggingSession.getState().registerWorkout();
    expect(useLoggingSession.getState().justRegisteredWorkout).toBe(true);

    useLoggingSession.getState().clearJustRegisteredWorkout();

    expect(useLoggingSession.getState().justRegisteredWorkout).toBe(false);
  });
});

describe('useLoggingSession.updateSet (ADR-0010: editing an already-recorded set in place)', () => {
  it("edits a set's own values, persisting the change and leaving the set count unchanged", async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 5 },
      load: { kind: 'weight', value: 100, unit: 'kg' },
      setKind: 'working',
    });
    const setId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets[0]!.id;

    await useLoggingSession.getState().updateSet(entryId, setId, {
      volume: { kind: 'reps', count: 8 },
      load: { kind: 'weight', value: 110, unit: 'kg' },
      setKind: 'working',
    });

    const sets =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets;
    expect(sets).toHaveLength(1);
    expect(sets[0]!.id).toBe(setId);
    expect(sets[0]!.load).toEqual({ kind: 'weight', value: 110, unit: 'kg' });
    expect(sets[0]!.volume).toEqual({ kind: 'reps', count: 8 });

    const persisted = await storage.getDraft();
    expect(persisted?.blocks[0]?.exercises[0]?.sets[0]?.load).toEqual({
      kind: 'weight',
      value: 110,
      unit: 'kg',
    });
  });

  it("resolves the entry's current block by id, the same as addSet (stale-block-id regression)", async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addBlock('A', 'straightSets');
    await useLoggingSession.getState().addBlock('B', 'straightSets');
    const blockA = useLoggingSession.getState().draft!.blocks[0]!.id;
    const blockB = useLoggingSession.getState().draft!.blocks[1]!.id;
    await useLoggingSession
      .getState()
      .addExerciseEntry('ex-1' as ExerciseId, blockA);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 5 },
      load: { kind: 'weight', value: 100, unit: 'kg' },
      setKind: 'working',
    });
    const setId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets[0]!.id;

    await useLoggingSession
      .getState()
      .moveExerciseAcrossBlocks(blockA, entryId, blockB);
    await useLoggingSession.getState().updateSet(entryId, setId, {
      volume: { kind: 'reps', count: 9 },
      load: { kind: 'weight', value: 100, unit: 'kg' },
      setKind: 'working',
    });

    const draft = useLoggingSession.getState().draft!;
    expect(draft.blocks[0]!.exercises).toHaveLength(0);
    expect(draft.blocks[1]!.exercises[0]!.sets[0]!.volume).toEqual({
      kind: 'reps',
      count: 9,
    });
  });

  it('is a no-op when the entry no longer resolves to any block (deleted in the meantime)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const blockId = useLoggingSession.getState().draft!.blocks[0]!.id;
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 5 },
      load: { kind: 'weight', value: 100, unit: 'kg' },
      setKind: 'working',
    });
    const setId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.sets[0]!.id;
    await useLoggingSession.getState().deleteExerciseEntry(blockId, entryId);

    await expect(
      useLoggingSession.getState().updateSet(entryId, setId, {
        volume: { kind: 'reps', count: 9 },
        load: { kind: 'weight', value: 100, unit: 'kg' },
        setKind: 'working',
      }),
    ).resolves.toBeUndefined();
  });
});

describe('useLoggingSession pending draft (FR-024, FR-027, FR-028; ADR-0009)', () => {
  it('starts empty and unpersisted; nothing is stored until the draft has a block', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();

    expect(useLoggingSession.getState().pendingDraft).toBeUndefined();
    expect(await storage.getDraft()).toBeUndefined();

    await useLoggingSession
      .getState()
      .setSessionDateTime('2026-09-11T09:00:00.000Z');
    expect(await storage.getDraft()).toBeUndefined(); // date-only edit persists nothing
  });

  it('an empty block alone is not content (ADR-0011) — persists only once the draft gains an exercise, then offers it as pendingDraft on the next initialize()', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();

    await useLoggingSession.getState().addBlock(undefined, 'straightSets');
    expect(await storage.getDraft()).toBeUndefined();

    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    expect(await storage.getDraft()).toBeDefined();

    await useLoggingSession.getState().initialize();
    // ADR-0011: the fresh active draft still starts with its own seeded
    // block — the offered pendingDraft is the one with real content.
    expect(useLoggingSession.getState().draft!.blocks).toHaveLength(1);
    expect(useLoggingSession.getState().pendingDraft?.blocks).toHaveLength(2);
  });

  it('addBlock/addExerciseEntry/addSet are no-ops while a pendingDraft is unresolved', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    await useLoggingSession.getState().initialize(); // re-open: now offers a pendingDraft

    expect(useLoggingSession.getState().pendingDraft).toBeDefined();
    const before = useLoggingSession.getState().draft!.blocks;

    await useLoggingSession.getState().addBlock('New', 'straightSets');
    expect(useLoggingSession.getState().draft!.blocks).toBe(before);

    await useLoggingSession.getState().addExerciseEntry('ex-2' as ExerciseId);
    expect(useLoggingSession.getState().draft!.blocks).toBe(before);
  });

  it('recoverPendingDraft loads the pending draft as the active one and clears the banner', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addBlock('Legs', 'straightSets');
    // Appends to the trailing ('Legs') block — the exercise this draft
    // needs to count as content worth persisting (ADR-0011).
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const savedId = useLoggingSession.getState().draft!.id;
    await useLoggingSession.getState().initialize();

    await useLoggingSession.getState().recoverPendingDraft();

    expect(useLoggingSession.getState().pendingDraft).toBeUndefined();
    expect(useLoggingSession.getState().draft!.id).toBe(savedId);
    expect(useLoggingSession.getState().draft!.blocks.at(-1)?.name).toBe(
      'Legs',
    );
  });

  it('discardPendingDraft removes it from storage and leaves the active draft untouched', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addBlock('Legs', 'straightSets');
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    await useLoggingSession.getState().initialize();
    const activeId = useLoggingSession.getState().draft!.id;

    await useLoggingSession.getState().discardPendingDraft();

    expect(useLoggingSession.getState().pendingDraft).toBeUndefined();
    expect(await storage.getDraft()).toBeUndefined();
    expect(useLoggingSession.getState().draft!.id).toBe(activeId);
    // ADR-0011: the fresh active draft still starts with its own seeded block.
    expect(useLoggingSession.getState().draft!.blocks).toHaveLength(1);
  });
});

describe('useLoggingSession registerWorkout (FR-027; ADR-0009)', () => {
  it('is a no-op while the active draft has no block', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    const before = useLoggingSession.getState().draft;

    await useLoggingSession.getState().registerWorkout();

    expect(useLoggingSession.getState().draft).toBe(before);
    expect(
      await storage.listSessions({ from: '2000-01-01', to: '2100-01-01' }),
    ).toEqual([]);
  });

  it('converts the draft to a Session and resets the active draft to a fresh, unpersisted one', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    // ADR-0011: an empty block alone is not content — registerWorkout is a
    // no-op without an exercise entry (draftHasContent).
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const draftId = useLoggingSession.getState().draft!.id;

    await useLoggingSession.getState().registerWorkout();

    expect(useLoggingSession.getState().draft!.id).not.toBe(draftId);
    // The fresh draft still starts with its own seeded block.
    expect(useLoggingSession.getState().draft!.blocks).toHaveLength(1);
    expect(useLoggingSession.getState().draft!.blocks[0]).toMatchObject({
      type: 'straightSets',
      exercises: [],
    });
    expect(await storage.getDraft()).toBeUndefined();
    const sessions = await storage.listSessions({
      from: '2000-01-01',
      to: '2100-01-01',
    });
    expect(sessions).toHaveLength(1);
  });
});

describe('useLoggingSession.editExercise (docs/requirements.md §7.1)', () => {
  it('leaves the catalogue as it was when the storage write fails (failed-template-save regression)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const original = {
      id: exerciseId,
      canonicalName: 'Back squat',
      aliases: [],
      defaultLoadType: 'weight' as const,
      defaultVolumeKind: 'reps' as const,
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength' as const,
    };
    await storage.saveExercise(original);
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();

    const failure = new Error('disk full');
    storage.changeExercises = vi.fn().mockRejectedValue(failure);

    await expect(
      useLoggingSession
        .getState()
        .editExercise(exerciseId, { trackEffort: true }),
    ).rejects.toThrow(failure);

    // Storage never got the new template, so neither did the catalogue.
    const catalogueEntry = useLoggingSession
      .getState()
      .catalogue.find((e) => e.id === exerciseId);
    expect(catalogueEntry?.trackEffort).toBe(false);
  });

  it('a failed write never drops a different exercise added while it was pending (concurrent-update regression)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const original = {
      id: exerciseId,
      canonicalName: 'Back squat',
      aliases: [],
      defaultLoadType: 'weight' as const,
      defaultVolumeKind: 'reps' as const,
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength' as const,
    };
    await storage.saveExercise(original);
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();

    const realChangeExercises = storage.changeExercises.bind(storage);
    let rejectTemplateWrite: (error: Error) => void;
    const pendingTemplateWrite = new Promise<never>((_, reject) => {
      rejectTemplateWrite = reject;
    });
    storage.changeExercises = vi
      .fn(realChangeExercises)
      .mockImplementationOnce(() => pendingTemplateWrite);

    const templateUpdate = useLoggingSession
      .getState()
      .editExercise(exerciseId, { trackEffort: true });

    // A second, unrelated exercise is created while the write above is still
    // pending. It takes its turn, and the failure doesn't stop it.
    const creation = useLoggingSession
      .getState()
      .createExercise({ canonicalName: 'Bench press' });

    rejectTemplateWrite!(new Error('disk full'));
    await expect(templateUpdate).rejects.toThrow('disk full');
    const created = await creation;

    const catalogue = useLoggingSession.getState().catalogue;
    expect(catalogue.some((e) => e.id === created.id)).toBe(true);
    expect(catalogue.find((e) => e.id === exerciseId)?.trackEffort).toBe(false);
  });

  it.each(['fails', 'lands'])(
    'a template update that %s keeps a category edited while it was pending (spec 016)',
    async (outcome) => {
      const storage = new InMemoryStorage();
      const id = 'ex-1' as ExerciseId;
      await storage.saveExercise({
        id,
        canonicalName: 'Back squat',
        aliases: [],
        category: { name: 'Legs', color: 'blue' },
        defaultLoadType: 'weight',
        defaultVolumeKind: 'reps',
        trackEffort: false,
        unilateral: false,
        discipline: 'Strength',
      });
      useLoggingSession.getState().configure(storage);
      await useLoggingSession.getState().initialize();
      const save = storage.changeExercises.bind(storage);
      let finish = () => {};
      const gate = new Promise<void>((resolve) => (finish = resolve));
      vi.spyOn(storage, 'changeExercises').mockImplementationOnce(
        async (change) => {
          await gate;
          if (outcome === 'fails') throw new Error('disk full');
          return save(change);
        },
      );
      const update = useLoggingSession
        .getState()
        .editExercise(id, { trackEffort: true })
        .catch(() => undefined);
      const recolour = useLoggingSession
        .getState()
        .editCategory('Legs', { color: 'green' });
      finish();
      await Promise.all([update, recolour]);
      expect(useLoggingSession.getState().catalogue[0]).toMatchObject({
        trackEffort: outcome === 'lands',
        category: { name: 'Legs', color: 'green' },
      });
      expect(useLoggingSession.getState().catalogue).toEqual(
        await storage.listExercises(),
      );
    },
  );
});

describe('useLoggingSession, overlapping exercise edits (spec 016)', () => {
  it('a late second read never replaces a newer one', async () => {
    const storage = new InMemoryStorage();
    const [{ id }] = await createExercise(storage, { canonicalName: 'Squat' });
    const session = useLoggingSession.getState();
    session.configure(storage);
    await session.initialize();
    const read = storage.listExercises.bind(storage);
    const gates: (() => void)[] = [];
    const held = async () => {
      const found = await read();
      await new Promise<void>((resolve) => gates.push(resolve));
      return found;
    };
    vi.spyOn(storage, 'listExercises')
      .mockImplementationOnce(held)
      .mockImplementationOnce(held);
    const opening = session.initialize();
    await session.editExercise(id, { trackEffort: true });
    gates[0]!();
    await vi.waitFor(() => expect(gates).toHaveLength(2));
    // Another tab changes it, and this one reads it again meanwhile.
    await storage.changeExercises(([squat]) => [
      { ...squat!, canonicalName: 'Back squat' },
    ]);
    await session.initialize();
    gates[1]!();
    await opening;
    expect(useLoggingSession.getState().catalogue).toEqual(await read());
  });

  it.each(['category', 'exercise'])(
    'opening the form shows every exercise when a %s is saved meanwhile',
    async (edited) => {
      const storage = new InMemoryStorage();
      const category = { name: 'Legs', color: 'blue' as const };
      const [{ id }] = await createExercise(storage, {
        canonicalName: 'Squat',
        category,
      });
      await createExercise(storage, { canonicalName: 'Row' });
      const session = useLoggingSession.getState();
      session.configure(storage);
      // As on a direct visit to `/exercises`.
      useLoggingSession.setState({ catalogue: [] });
      const read = storage.listExercises.bind(storage);
      let finish = () => {};
      const gate = new Promise<void>((resolve) => (finish = resolve));
      vi.spyOn(storage, 'listExercises').mockImplementationOnce(async () => {
        const before = await read();
        await gate;
        return before;
      });
      const opening = session.initialize();
      await (edited === 'category'
        ? session.editCategory('Legs', { color: 'plum' })
        : session.editExercise(id, { trackEffort: true }));
      finish();
      await opening;
      expect(useLoggingSession.getState().catalogue).toEqual(await read());
      expect(useLoggingSession.getState().catalogue).toHaveLength(2);
    },
  );

  it('are shown in the order they are stored', async () => {
    const storage = new InMemoryStorage();
    const session = useLoggingSession.getState();
    session.configure(storage);
    await session.initialize();
    const { id } = await session.createExercise({
      canonicalName: 'Squat',
      category: { name: 'Legs', color: 'blue' },
    });
    // The first write lands at once, but its result takes longer to come back.
    const save = storage.changeExercises.bind(storage);
    vi.spyOn(storage, 'changeExercises').mockImplementationOnce(
      async (change) => {
        const changed = await save(change);
        await new Promise((resolve) => setTimeout(resolve, 5));
        return changed;
      },
    );
    await Promise.all([
      session.editCategory('Legs', { name: 'Lower' }),
      session.editExercise(id, { category: null }),
    ]);
    expect(useLoggingSession.getState().catalogue).toEqual(
      await storage.listExercises(),
    );
    expect(await storage.getExercise(id)).not.toHaveProperty('category');
  });
});

describe('useLoggingSession.mergeExercises (Copilot review, PR #22)', () => {
  it('queues a concurrent draft write behind an in-flight merge, instead of letting it land unordered against the merge’s own draft rewrite', async () => {
    const storage = new InMemoryStorage();
    const survivorId = 'ex-survivor' as ExerciseId;
    const loserId = 'ex-loser' as ExerciseId;
    await storage.saveExercise({
      id: survivorId,
      canonicalName: 'Back squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveExercise({
      id: loserId,
      canonicalName: 'Barbell squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();

    let releaseMerge = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseMerge = resolve;
    });
    const originalMergeExercises = storage.mergeExercises.bind(storage);
    vi.spyOn(storage, 'mergeExercises').mockImplementation(async (a, b) => {
      await gate;
      return originalMergeExercises(a, b);
    });

    const mergePromise = useLoggingSession
      .getState()
      .mergeExercises(survivorId, loserId);

    let addExerciseEntryResolved = false;
    const addExerciseEntryPromise = useLoggingSession
      .getState()
      .addExerciseEntry(survivorId)
      .then(() => {
        addExerciseEntryResolved = true;
      });

    // Give any not-actually-queued microtasks a chance to run — if
    // `addExerciseEntry` weren't queued behind the gated merge, its own
    // (ungated) storage write would have already resolved by now.
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(addExerciseEntryResolved).toBe(false);

    releaseMerge();
    await mergePromise;
    await addExerciseEntryPromise;

    expect(addExerciseEntryResolved).toBe(true);
    expect(
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.exerciseId,
    ).toBe(survivorId);
  });
});

describe('replaceExercises (spec 021 FR-006)', () => {
  const [from, into] = ['old', 'new'] as ExerciseId[];
  const named = () =>
    useLoggingSession.getState().draft?.blocks[0]?.exercises[0]?.exerciseId;

  it.each([
    ['a change that will finish later', true, into],
    ['a change that failed', false, from],
  ])('after %s, the form names what is stored', async (_name, later, then) => {
    const store = useLoggingSession.getState();
    store.configure(new InMemoryStorage());
    useLoggingSession.setState({ draft: undefined, saveFailure: undefined });
    await store.initialize();
    await store.addExerciseEntry(from!);

    const error = new StorageError('no');
    error.finishesLater = later;
    await expect(
      store.replaceExercises([{ from: from!, into: into! }], () =>
        Promise.reject(error),
      ),
    ).rejects.toBe(error);
    expect(named()).toBe(then);
    expect(useLoggingSession.getState().history).toHaveLength(later ? 0 : 1);
  });

  it('a change made meanwhile is stored under the new exercise, and the form offers the new catalogue', async () => {
    const storage = new InMemoryStorage();
    const [kept] = await createExercise(storage, { canonicalName: 'Squat' });
    const store = useLoggingSession.getState();
    store.configure(storage);
    useLoggingSession.setState({ draft: undefined, saveFailure: undefined });
    await store.initialize();
    await store.addExerciseEntry(from!);
    useLoggingSession.setState({ catalogue: [] });

    let finish = () => {};
    const change = vi.fn(async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      // As the import's own write does.
      const stored = (await storage.getDraft())!;
      await storage.saveDraft(
        repointReplaced(stored, [{ from: from!, into: into! }]),
      );
    });
    const replacing = store.replaceExercises(
      [{ from: from!, into: into! }],
      change,
    );
    const renaming = store.renameSession('Legs');
    await vi.waitFor(() => expect(change).toHaveBeenCalled());
    finish();
    await Promise.all([replacing, renaming]);

    const stored = await storage.getDraft();
    expect(stored?.name).toBe('Legs');
    expect(stored?.blocks[0]?.exercises[0]?.exerciseId).toBe(into);
    await vi.waitFor(() =>
      expect(useLoggingSession.getState().catalogue).toEqual([kept]),
    );
  });
});
