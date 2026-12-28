import { useStorageDurabilityStore } from '@/application/storage-durability-store';
import { InMemoryStorageDurability } from '../../../support/storage-durability';
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes } from 'react-router-dom';
import { SessionDetailScreen } from '@/presentation/diary/session-detail-screen';
import { useDeletedWorkouts } from '@/application/diary/deleted-workouts-store';
import { HeaderNav } from '@/presentation/nav/header-nav';
import { ScreenTitleProvider } from '@/presentation/nav/screen-title';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { useStorageAccess } from '@/application/storage-access';
import { useLoggingSession } from '@/application/logging/logging-store';
import { hasUnconfirmedEntry } from '@/application/logging/unconfirmed-entry-tracker';
import { StorageError } from '@/application/errors';
import { createSession } from '@/domain/session';
import { createBlock } from '@/domain/block';
import { createSet } from '@/domain/set';
import { createLoad } from '@/domain/load';
import { createVolume } from '@/domain/volume';
import type { ExerciseId, SessionId } from '@/domain/ids';
import { InMemoryStorage, MemoryDataRouter } from '../../../support';

/** The "Add exercise to block" button of the block with this name. */
function addExerciseButton(blockName: string): HTMLElement {
  return within(screen.getByRole('region', { name: blockName })).getByRole(
    'button',
    { name: 'Add exercise to block' },
  );
}

describe('SessionDetailScreen (FR-004/005)', () => {
  it('renders a session’s blocks/exercises/sets and persists a set deletion via saveSession', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            exercises: [
              {
                exerciseId,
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
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('100kg')).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: /delete 5 x 100kg/i }),
    );
    const durability = new InMemoryStorageDurability();
    useStorageDurabilityStore.getState().configure(durability);
    await userEvent.click(screen.getByRole('button', { name: 'Save session' }));
    expect(durability.requests).toBe(1);

    await waitFor(async () => {
      const saved = await storage.getSession(sessionId);
      expect(saved?.blocks[0]?.exercises[0]?.sets).toHaveLength(0);
    });
  });

  it("editing a set's weight preserves its setKind and completed — not the add-form's fixed 'working'/true (ADR-0010, Copilot review, PR #27)", async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            exercises: [
              {
                exerciseId,
                notes: '',
                sets: [
                  createSet({
                    volume: createVolume({ kind: 'reps', count: 5 }),
                    load: createLoad({
                      kind: 'weight',
                      value: 100,
                      unit: 'kg',
                    }),
                    setKind: 'warmUp',
                    completed: false,
                  }),
                ],
              },
            ],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    await userEvent.click(
      screen.getByRole('button', { name: /5 100kg, edit set/i }),
    );
    // Only the set's own actions show while it is edited (ADR-0027).
    expect(
      screen.queryByRole('button', { name: 'Save session' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Discard changes' }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      screen.getByRole('button', { name: 'Discard changes' }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: /5 100kg, edit set/i }),
    );
    const weightField = screen.getByRole('spinbutton', { name: /weight/i });
    await userEvent.clear(weightField);
    await userEvent.type(weightField, '110');
    await userEvent.click(
      screen.getByRole('button', { name: /save changes/i }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save session' }));

    await waitFor(async () => {
      const saved = await storage.getSession(sessionId);
      const set = saved?.blocks[0]?.exercises[0]?.sets[0];
      expect(set?.load).toEqual({ kind: 'weight', value: 110, unit: 'kg' });
      expect(set?.setKind).toBe('warmUp');
      expect(set?.completed).toBe(false);
    });
  });

  it("reorders blocks via a block's own Move up/Move down menu items, persisting the new order via saveSession (ADR-0013)", async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            name: 'Push day',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
          createBlock({ type: 'straightSets', name: 'Leg day', exercises: [] }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Push day')).toBeInTheDocument();
      expect(screen.getByText('Leg day')).toBeInTheDocument();
    });

    await userEvent.click(
      screen.getByRole('button', { name: 'Push day actions' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Move down' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save session' }));

    await waitFor(async () => {
      const saved = await storage.getSession(sessionId);
      expect(saved?.blocks.map((b) => b.name)).toEqual(['Leg day', 'Push day']);
    });
  });

  it("adding an exercise via a block's own control adds it to that block and persists the change (ADR-0011: no more top-level/loose control)", async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            name: 'Push day',
            exercises: [
              {
                exerciseId,
                notes: '',
                sets: [],
              },
            ],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    useLoggingSession.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    await userEvent.click(addExerciseButton('Push day'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Deadlift',
    );
    await userEvent.click(screen.getByText('Create "Deadlift"'));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Deadlift' }),
      ).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole('button', { name: 'Save session' }));

    await waitFor(async () => {
      const saved = await storage.getSession(sessionId);
      expect(saved?.blocks).toHaveLength(1);
      const exerciseIds = saved?.blocks.flatMap((block) =>
        block.exercises.map((entry) => entry.exerciseId),
      );
      expect(exerciseIds).toHaveLength(2);
    });
  });

  it('an edit made while an exercise is being created is not lost when that creation resolves (stale-closure regression)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            name: 'Push day',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
          // A second, independent block — ADR-0011 removed the top-level/
          // "loose" add control, so the exercise creation below must
          // target a specific block's own control; deleting this other
          // block while that's pending is what keeps the two edits
          // genuinely independent (the stale-closure scenario this test
          // guards against).
          createBlock({ type: 'straightSets', name: 'Leg day', exercises: [] }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    useLoggingSession.getState().configure(storage);

    // Gate `saveExercise` so the component's `await createExercise(...)`
    // stays pending until this test explicitly releases it — the window
    // in which another edit (below) can land first.
    let releaseSave: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const realChangeExercises = storage.changeExercises.bind(storage);
    storage.changeExercises = async (change) => {
      await gate;
      return realChangeExercises(change);
    };

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    // Start creating "Deadlift" in "Push day" — this awaits the gated
    // `saveExercise` and will not resolve until `releaseSave()` below.
    await userEvent.click(addExerciseButton('Push day'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Deadlift',
    );
    await userEvent.click(screen.getByText('Create "Deadlift"'));

    // While that create is still pending, make a second, independent edit
    // whose effect a stale closure would silently undo: deleting the
    // unrelated "Leg day" block. A stale-closure regression would rebuild
    // its own `next` from the pre-delete snapshot it captured before the
    // await, resurrecting "Leg day" once it finally persists — a count
    // -only assertion (e.g. "2 blocks") can't tell that apart from the
    // correct outcome, since both happen to end up with the same number
    // of blocks; asserting Leg day is actually gone can.
    //
    await userEvent.click(
      screen.getByRole('button', { name: 'Leg day actions' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete block' }));

    releaseSave();

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Deadlift' }),
      ).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole('button', { name: 'Save session' }));

    await waitFor(async () => {
      const saved = await storage.getSession(sessionId);
      // The delete survived: "Leg day" never comes back.
      expect(saved?.blocks.some((b) => b.name === 'Leg day')).toBe(false);
      // The create also survived: Deadlift is recorded somewhere.
      const catalogue = await storage.listExercises();
      const deadliftId = catalogue.find(
        (e) => e.canonicalName === 'Deadlift',
      )?.id;
      expect(deadliftId).toBeDefined();
      const exerciseIds = saved?.blocks.flatMap((block) =>
        block.exercises.map((entry) => entry.exerciseId),
      );
      expect(exerciseIds).toContain(deadliftId);
    });
  });

  it('a failed "Save session" leaves the edits in place and retrying succeeds (save-retry regression)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    useLoggingSession.getState().configure(storage);

    // The first "Save session" click below rejects, simulating a transient
    // storage failure (e.g. a lost File System Access permission). Every
    // save after that succeeds.
    let nextSaveShouldFail = true;
    const realSaveSession = storage.saveSession.bind(storage);
    storage.saveSession = async (session) => {
      if (nextSaveShouldFail) {
        nextSaveShouldFail = false;
        throw new Error('simulated transient save failure');
      }
      return realSaveSession(session);
    };
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    await userEvent.click(addExerciseButton('Block 1'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Deadlift',
    );
    await userEvent.click(screen.getByText('Create "Deadlift"'));

    await userEvent.click(screen.getByRole('button', { name: 'Save session' }));

    await waitFor(() => {
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Failed to save session',
        expect.any(Error),
      );
    });

    // The failed save must not have navigated away or dropped the edit —
    // Deadlift is still on screen, and clicking "Save session" again
    // retries against the (now unblocked) storage.
    expect(
      screen.getByRole('heading', { name: 'Deadlift' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save session' }));

    await waitFor(async () => {
      const saved = await storage.getSession(sessionId);
      const exerciseIds = saved?.blocks.flatMap((block) =>
        block.exercises.map((entry) => entry.exerciseId),
      );
      const catalogue = await storage.listExercises();
      const deadliftId = catalogue.find(
        (e) => e.canonicalName === 'Deadlift',
      )?.id;
      expect(exerciseIds).toContain(deadliftId);
    });

    consoleErrorSpy.mockRestore();
  });

  it('a block created via "Add block" keeps its header/controls after an exercise is added to it (FR-2 regression)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            name: 'Push day',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    useLoggingSession.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole('button', { name: 'Add block' }));

    // Still unnamed, still explicitly created: FR-2 requires it to show
    // its position label and stay renameable/deletable — never collapse
    // to "bare" (chrome-less) rendering just because it has no name yet.
    await waitFor(() => {
      expect(screen.getByText('Block 2')).toBeInTheDocument();
    });
    expect(
      screen.getByRole('button', { name: 'Block 2 actions' }),
    ).toBeInTheDocument();

    await userEvent.click(addExerciseButton('Block 2'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Deadlift',
    );
    await userEvent.click(screen.getByText('Create "Deadlift"'));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Deadlift' }),
      ).toBeInTheDocument();
    });

    // The block this exercise landed in must still be a real block, not
    // a bare/chrome-less one, even though it's unnamed and now non-empty.
    expect(screen.getByText('Block 2')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Block 2 actions' }),
    ).toBeInTheDocument();
  });

  it('a session with zero blocks offers only "Add block"; the first block created is numbered Block 1 (ADR-0011: no more top-level/loose add)', async () => {
    const storage = new InMemoryStorage();
    const sessionId = 's1' as SessionId;
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [],
      }),
    );
    useStorageAccess.getState().configure(storage);
    useLoggingSession.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Add block' }),
      ).toBeInTheDocument();
    });
    // With zero blocks, there is no exercise-adding control at all — every
    // exercise now belongs to a specific block's own control.
    expect(
      screen.queryByRole('button', { name: /add exercise/i }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
    await waitFor(() => {
      expect(screen.getByText('Block 1')).toBeInTheDocument();
    });
    expect(screen.queryByText('Block 2')).not.toBeInTheDocument();

    await userEvent.click(addExerciseButton('Block 1'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Lat pulldown',
    );
    await userEvent.click(screen.getByText('Create "Lat pulldown"'));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Lat pulldown' }),
      ).toBeInTheDocument();
    });
  });

  it('a block keeps its header/controls even after its last exercise is deleted (ADR-0011: no more chrome-less/"loose" rendering)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            name: 'Push day',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    useLoggingSession.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText('Push day')).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Squat actions' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Delete exercise' }),
    );

    // Now empty, but still a real block: "Push day" and its rename/delete
    // controls stay visible, unlike the old "loose" container.
    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: 'Squat' }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText('Push day')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Push day actions' }),
    ).toBeInTheDocument();
  });

  it('saving an exercise template re-syncs the logging store, not just this screen (stale-template regression)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            name: 'Push day',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    // Same setup as the composition root (main.tsx) — both stores share
    // the same storage instance, and the logging session is "already
    // initialized" the way it would be from an earlier visit to
    // LoggingScreen before navigating here.
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    await userEvent.click(
      screen.getByRole('button', { name: 'Squat actions' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: /edit exercise/i }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Advanced settings' }),
    );
    await userEvent.click(
      screen.getByRole('checkbox', { name: /track effort/i }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: /save changes/i }),
    );

    // The logging store's own in-memory catalogue — not just underlying
    // storage — must reflect the template change too, or returning to
    // LoggingScreen would render the old template (and its set-entry
    // controls) until its next initialize().
    await waitFor(() => {
      const catalogue = useLoggingSession.getState().catalogue;
      const updated = catalogue.find((e) => e.id === exerciseId);
      expect(updated?.trackEffort).toBe(true);
    });
  });

  it('keeps the template editor open and the old template applied when the storage write fails (failed-template-save regression)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            name: 'Push day',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    storage.changeExercises = vi.fn().mockRejectedValue(new Error('disk full'));
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    await userEvent.click(
      screen.getByRole('button', { name: 'Squat actions' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: /edit exercise/i }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Advanced settings' }),
    );
    await userEvent.click(
      screen.getByRole('checkbox', { name: /track effort/i }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: /save changes/i }),
    );

    // A rejected write must never close the editor or apply the
    // never-persisted template — the prior (optimistic-then-close)
    // behavior left this screen recording new sets under a template that
    // silently reverted on the next reload, with no way to retry.
    await waitFor(() => {
      expect(consoleError).toHaveBeenCalled();
    });
    expect(
      screen.getByRole('dialog', { name: /manage squat/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: /track effort/i }),
    ).toBeChecked();

    consoleError.mockRestore();
  });

  it('creating an exercise re-syncs the logging store, not just this screen (stale-catalogue regression)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            name: 'Push day',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    // Same setup as the composition root (main.tsx) — both stores share
    // the same storage instance, and the logging session is "already
    // initialized" the way it would be from an earlier visit to
    // LoggingScreen before navigating here.
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    await userEvent.click(addExerciseButton('Push day'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Deadlift',
    );
    await userEvent.click(screen.getByText('Create "Deadlift"'));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Deadlift' }),
      ).toBeInTheDocument();
    });

    // The logging store's own in-memory catalogue — not just underlying
    // storage — must include the new exercise too, or returning to
    // LoggingScreen would search a stale catalogue that's missing it
    // (and could offer to create a duplicate).
    const catalogue = useLoggingSession.getState().catalogue;
    expect(catalogue.some((e) => e.canonicalName === 'Deadlift')).toBe(true);
  });

  it('registers a back arrow to /diary in the navbar, replacing the old floating close button (ADR-0014)', async () => {
    const storage = new InMemoryStorage();
    const sessionId = 's1' as SessionId;
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [],
      }),
    );
    useStorageAccess.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <ScreenTitleProvider>
          <HeaderNav />
          <Routes>
            <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
          </Routes>
        </ScreenTitleProvider>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute(
        'href',
        '/diary',
      );
    });
  });

  it('disables "Save session" while an exercise creation is still in flight (race-condition regression, Copilot review PR #42)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    useLoggingSession.getState().configure(storage);

    let releaseSave: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const realChangeExercises = storage.changeExercises.bind(storage);
    storage.changeExercises = async (change) => {
      await gate;
      return realChangeExercises(change);
    };

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    await userEvent.click(addExerciseButton('Block 1'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Deadlift',
    );
    await userEvent.click(screen.getByText('Create "Deadlift"'));

    // Still pending: a tap here must not serialize `editable` from before
    // this creation's own `addExerciseToBlock` lands.
    expect(screen.getByRole('button', { name: 'Save session' })).toBeDisabled();

    releaseSave();

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Deadlift' }),
      ).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Save session' }),
      ).not.toBeDisabled();
    });

    await userEvent.click(screen.getByRole('button', { name: 'Save session' }));

    await waitFor(async () => {
      const saved = await storage.getSession(sessionId);
      const exerciseIds = saved?.blocks.flatMap((block) =>
        block.exercises.map((entry) => entry.exerciseId),
      );
      const catalogue = await storage.listExercises();
      const deadliftId = catalogue.find(
        (e) => e.canonicalName === 'Deadlift',
      )?.id;
      expect(exerciseIds).toEqual([exerciseId, deadliftId]);
    });
  });

  it('shows an accessible error and keeps edits in place when "Save session" fails (Copilot review PR #42)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    storage.saveSession = vi.fn().mockRejectedValue(new Error('disk full'));
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save session' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /couldn't save your changes/i,
      );
    });
    // Stayed on this screen — a failed save must not navigate away and
    // strand the user with no way to retry.
    expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Save session' }),
    ).not.toBeDisabled();

    consoleErrorSpy.mockRestore();
  });

  it('offers Save / Discard / Keep editing when leaving via the navbar back arrow with unsaved edits, and stays put on Keep editing (Copilot review PR #42)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            name: 'Push day',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <ScreenTitleProvider>
          <HeaderNav />
          <Routes>
            <Route path="/diary" element={<p>Diary screen</p>} />
            <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
          </Routes>
        </ScreenTitleProvider>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    // An edit with nothing saved yet.
    const block = screen.getByRole('region');
    await userEvent.click(
      within(within(block).getAllByRole('heading')[0]!).getByRole('button'),
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Block name' }),
      '{End} (edited){Enter}',
    );

    await userEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(
      screen.getByRole('alertdialog', { name: /unsaved changes/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Diary screen')).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: /keep editing/i }),
    );
    expect(
      screen.queryByRole('alertdialog', { name: /unsaved changes/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Diary screen')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Back' }));
    await userEvent.click(
      within(
        screen.getByRole('alertdialog', { name: /unsaved changes/i }),
      ).getByRole('button', { name: /discard changes/i }),
    );
    expect(screen.getByText('Diary screen')).toBeInTheDocument();
  });

  it('saves the edits and then leaves when "Save session" is chosen in the back-arrow prompt', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            name: 'Push day',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <ScreenTitleProvider>
          <HeaderNav />
          <Routes>
            <Route path="/diary" element={<p>Diary screen</p>} />
            <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
          </Routes>
        </ScreenTitleProvider>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Squat' }),
      ).toBeInTheDocument();
    });

    const block = screen.getByRole('region');
    await userEvent.click(
      within(within(block).getAllByRole('heading')[0]!).getByRole('button'),
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Block name' }),
      '{End} (edited){Enter}',
    );

    await userEvent.click(screen.getByRole('link', { name: 'Back' }));
    const dialog = screen.getByRole('alertdialog', {
      name: /unsaved changes/i,
    });
    await userEvent.click(
      within(dialog).getByRole('button', { name: /save session/i }),
    );

    await waitFor(() => {
      expect(screen.getByText('Diary screen')).toBeInTheDocument();
    });
    const saved = await storage.getSession(sessionId);
    expect(saved?.blocks[0]?.name).toBe('Push day (edited)');
  });

  it('navigates via the navbar back arrow without confirming when nothing has been edited', async () => {
    const storage = new InMemoryStorage();
    const sessionId = 's1' as SessionId;
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [],
      }),
    );
    useStorageAccess.getState().configure(storage);

    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <ScreenTitleProvider>
          <HeaderNav />
          <Routes>
            <Route path="/diary" element={<p>Diary screen</p>} />
            <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
          </Routes>
        </ScreenTitleProvider>
      </MemoryDataRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Back' })).toBeInTheDocument();
    });

    const confirmSpy = vi.spyOn(window, 'confirm');
    await userEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Diary screen')).toBeInTheDocument();

    confirmSpy.mockRestore();
  });

  describe('header workout menu (ADR-0019)', () => {
    async function renderDetail(extra: { name?: string } = {}) {
      const storage = new InMemoryStorage();
      const sessionId = 's1' as SessionId;
      await storage.saveSession(
        createSession({
          id: sessionId,
          dateTime: '2026-09-11T10:00:00.000Z',
          notes: '',
          blocks: [],
          ...extra,
        }),
      );
      useStorageAccess.getState().configure(storage);
      render(
        <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
          <ScreenTitleProvider>
            <HeaderNav />
            <Routes>
              <Route
                path="/diary/:sessionId"
                element={<SessionDetailScreen />}
              />
              <Route path="/diary" element={<p>Diary page</p>} />
            </Routes>
          </ScreenTitleProvider>
        </MemoryDataRouter>,
      );
      await screen.findByRole('button', { name: 'Workout actions' });
      return { storage, sessionId };
    }

    it('replaces the app menu with a "⋮" menu offering delete', async () => {
      await renderDetail();

      expect(
        screen.queryByRole('button', { name: 'Menu' }),
      ).not.toBeInTheDocument();
      await userEvent.click(
        screen.getByRole('button', { name: 'Workout actions' }),
      );
      expect(
        screen.queryByRole('button', { name: 'Rename workout' }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Delete workout' }),
      ).toBeInTheDocument();
    });

    it('renaming shows the name as the title and persists it on "Save session"; a blank name clears it', async () => {
      const { storage, sessionId } = await renderDetail();

      const heading = screen.getByRole('heading', { level: 1 });
      await userEvent.click(within(heading).getByRole('button'));
      await userEvent.type(
        screen.getByRole('textbox', { name: 'Workout name' }),
        'Push day{Enter}',
      );

      expect(
        screen.getByRole('heading', { name: 'Push day' }),
      ).toBeInTheDocument();
      // Explicit-save model (ADR-0017): nothing persisted yet.
      expect((await storage.getSession(sessionId))?.name).toBeUndefined();

      await userEvent.click(
        screen.getByRole('button', { name: 'Save session' }),
      );
      await waitFor(async () => {
        expect((await storage.getSession(sessionId))?.name).toBe('Push day');
      });
    });

    it('prefills the rename field with the current name, and an emptied field clears it back to the date title', async () => {
      await renderDetail({ name: 'Leg day' });
      expect(
        screen.getByRole('heading', { name: 'Leg day' }),
      ).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Leg day' }));
      const field = screen.getByRole('textbox', { name: 'Workout name' });
      expect(field).toHaveValue('Leg day');
      await userEvent.clear(field);
      await userEvent.type(field, '{Enter}');

      expect(
        screen.getByRole('heading', { name: /^\d{1,2} [A-Z][a-z]{2} \d{4}$/ }),
      ).toBeInTheDocument();
    });

    async function chooseDelete() {
      await userEvent.click(
        screen.getByRole('button', { name: 'Workout actions' }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Delete workout' }),
      );
    }

    it('deletes without asking, returns to the diary and leaves it undoable (spec 022 FR-001/002)', async () => {
      const { storage, sessionId } = await renderDetail();
      const before = await storage.getSession(sessionId);
      const confirm = vi.spyOn(window, 'confirm');

      await chooseDelete();

      expect(confirm).not.toHaveBeenCalled();
      expect(await screen.findByText('Diary page')).toBeInTheDocument();
      expect(await storage.getSession(sessionId)).toBeUndefined();
      const [batch] = useDeletedWorkouts.getState().batches;
      expect(batch).toMatchObject({ count: 1 });

      await act(() => useDeletedWorkouts.getState().undo(batch!.batchId));
      expect(await storage.getSession(sessionId)).toEqual(before);
      confirm.mockRestore();
    });

    it('asks first when there are unsaved edits, which Undo won’t bring back', async () => {
      const { storage, sessionId } = await renderDetail();
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));

      await chooseDelete();

      expect(confirm).toHaveBeenCalledExactlyOnceWith(
        'Delete this workout? Undo won’t bring back your unsaved changes.',
      );
      expect(screen.queryByText('Diary page')).not.toBeInTheDocument();
      expect(await storage.getSession(sessionId)).toBeDefined();
      expect(useDeletedWorkouts.getState().batches).toEqual([]);

      // The menu stays open behind a declined question.
      confirm.mockReturnValue(true);
      await userEvent.click(
        screen.getByRole('button', { name: 'Delete workout' }),
      );
      expect(await screen.findByText('Diary page')).toBeInTheDocument();
      expect(await storage.getSession(sessionId)).toBeUndefined();
      confirm.mockRestore();
    });

    it('stays and says so when the workout can’t be deleted, offering no undo', async () => {
      const { storage, sessionId } = await renderDetail();
      vi.spyOn(storage, 'deleteSession').mockRejectedValueOnce(new Error('no'));

      await chooseDelete();

      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Couldn't delete this workout",
      );
      expect(await storage.getSession(sessionId)).toBeDefined();
      expect(useDeletedWorkouts.getState().batches).toEqual([]);
    });
  });
});

describe('SessionDetailScreen undo (ADR-0026)', () => {
  it('walks back edits, renames and exercise edits left of the menu, leaving nothing unsaved', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    const sessionId = 's1' as SessionId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            exercises: [{ exerciseId, notes: '', sets: [] }],
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <ScreenTitleProvider>
          <HeaderNav />
          <Routes>
            <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
            <Route path="/diary" element={<p>Diary page</p>} />
          </Routes>
        </ScreenTitleProvider>
      </MemoryDataRouter>,
    );
    const menu = await screen.findByRole('button', { name: 'Workout actions' });
    const undo = () => screen.getByRole('button', { name: /^undo/i });
    expect(undo()).toBeDisabled();
    expect(
      undo().compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
    await userEvent.click(
      within(screen.getByRole('heading', { level: 1 })).getByRole('button'),
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Workout name' }),
      'Push day{Enter}',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Squat actions' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: /edit exercise/i }),
    );
    const nameInput = screen.getByRole('textbox', { name: 'Rename exercise' });
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, 'Front squat');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('heading', { name: 'Front squat' });

    // Undoing it can fail: that is said, and the step stays (spec 021 FR-009).
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    let fail = () => {};
    const changing = vi
      .spyOn(storage, 'changeExercises')
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            fail = () =>
              reject(new StorageError('full', undefined, 'quota-exceeded'));
          }),
      );
    changing.mockClear();
    // The second tap is too early: it must not skip to the step before.
    await userEvent.dblClick(
      screen.getByRole('button', { name: 'Undo: Exercise edited' }),
    );
    expect(changing).toHaveBeenCalledTimes(1);
    act(() => fail());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The exercise wasn’t changed back. Your device is out of space',
    );
    expect(
      screen.getByRole('heading', { name: 'Front squat' }),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Undo: Exercise edited' }),
    );
    await screen.findByRole('heading', { name: 'Squat' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect((await storage.getExercise(exerciseId))?.canonicalName).toBe(
      'Squat',
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Undo: Workout renamed' }),
    );
    expect(
      screen.queryByRole('heading', { name: 'Push day' }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Undo: Block added' }),
    );
    expect(
      screen.queryByRole('region', { name: 'Block 2' }),
    ).not.toBeInTheDocument();
    expect(undo()).toBeDisabled();

    // Everything undone: leaving asks nothing.
    await userEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(await screen.findByText('Diary page')).toBeInTheDocument();
  });
});

describe('SessionDetailScreen block name', () => {
  it('can be cleared back to the numbered name (regression)', async () => {
    const storage = new InMemoryStorage();
    const sessionId = 's1' as SessionId;
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({ name: 'Legs', type: 'straightSets', exercises: [] }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    render(
      <MemoryDataRouter initialEntries={[`/diary/${sessionId}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );

    const legs = await screen.findByRole('region', { name: 'Legs' });
    await userEvent.click(within(legs).getByRole('button', { name: 'Legs' }));
    const field = screen.getByRole('textbox', { name: 'Block name' });
    await userEvent.clear(field);
    await userEvent.type(field, '{Enter}');

    expect(screen.getByRole('region', { name: 'Block 1' })).toBeInTheDocument();
  });

  it('never shows one workout at the address of another (spec 014 FR-004)', async () => {
    const storage = new InMemoryStorage();
    await storage.saveSession(
      createSession({
        id: 'here' as SessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [createBlock({ type: 'straightSets', exercises: [] })],
      }),
    );
    useStorageAccess.getState().configure(storage);
    render(
      <MemoryDataRouter initialEntries={['/diary/here']}>
        <Link to="/diary/gone">Next</Link>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );
    await screen.findByRole('button', { name: 'Save session' });
    // An edit not saved yet holds an app update back.
    await userEvent.click(screen.getByRole('button', { name: /add block/i }));
    await waitFor(() => expect(hasUnconfirmedEntry()).toBe(true));

    await userEvent.click(screen.getByRole('link', { name: 'Next' }));
    const question = screen.getByRole('alertdialog');
    await userEvent.click(
      within(question).getByRole('button', { name: /discard/i }),
    );
    expect(await screen.findByText(/isn’t in your diary/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Save session' }),
    ).not.toBeInTheDocument();
  });

  it('reads the workout again after a reconnection, but never under edits (spec 014 FR-001)', async () => {
    const storage = new InMemoryStorage();
    const id = 's1' as SessionId;
    const save = (name: string) =>
      storage.saveSession(
        createSession({
          id,
          name,
          dateTime: '2026-09-11T10:00:00.000Z',
          notes: '',
          blocks: [createBlock({ type: 'straightSets', exercises: [] })],
        }),
      );
    const reconnect = () =>
      act(async () => {
        useStorageStatusStore.setState((state) => ({
          timesReconnected: state.timesReconnected + 1,
        }));
        await Promise.resolve();
      });
    await save('Push');
    useStorageAccess.getState().configure(storage);
    render(
      <MemoryDataRouter initialEntries={[`/diary/${id}`]}>
        <Routes>
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );
    await screen.findByText('Push');
    await save('Legs');
    await reconnect();
    await screen.findByText('Legs');

    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(storage, 'getSession').mockRejectedValueOnce(new Error('no'));
    await reconnect();
    await screen.findByText(/couldn’t be loaded/);
    expect(screen.getByText('Legs')).toBeInTheDocument();

    await storage.deleteSession(id);
    await reconnect();
    await screen.findByText(/isn’t in your diary/);
    expect(
      screen.queryByRole('button', { name: /add block/i }),
    ).not.toBeInTheDocument();
    await save('Legs');
    await reconnect();
    await screen.findByText('Legs');

    await userEvent.click(screen.getByRole('button', { name: /add block/i }));
    await save('Pull');
    await reconnect();
    expect(screen.getByText('Legs')).toBeInTheDocument();
    expect(screen.queryByText('Pull')).not.toBeInTheDocument();
  });
});

describe('Leaving a workout with unsaved edits (spec 021 FR-003)', () => {
  const sessionId = 's1' as SessionId;

  /** Opened from Insights, so that going back isn't going to the diary. */
  async function open() {
    const storage = new InMemoryStorage();
    await storage.saveSession(
      createSession({
        id: sessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [],
      }),
    );
    useStorageAccess.getState().configure(storage);
    let goBack = () => Promise.resolve();
    render(
      <MemoryDataRouter
        initialEntries={['/insights', `/diary/${sessionId}`]}
        onRouter={(router) => {
          goBack = () => router.navigate(-1);
        }}
      >
        <ScreenTitleProvider>
          <HeaderNav />
          <Routes>
            <Route path="/insights" element={<p>Insights page</p>} />
            <Route path="/diary" element={<p>Diary page</p>} />
            <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
          </Routes>
        </ScreenTitleProvider>
      </MemoryDataRouter>,
    );
    const addBlock = await screen.findByRole('button', { name: 'Add block' });
    return { storage, addBlock, back: () => act(() => goBack()) };
  }

  const answer = async (name: RegExp) =>
    userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name,
      }),
    );

  /** Whether the browser would ask before reloading or closing the tab. */
  const reloadIsHeld = () =>
    !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

  it('asks nothing when nothing has changed', async () => {
    const { back } = await open();
    expect(reloadIsHeld()).toBe(false);
    await back();
    expect(await screen.findByText('Insights page')).toBeInTheDocument();
  });

  it('asks on the back gesture, every time, and discards only when told to', async () => {
    const { storage, addBlock, back } = await open();
    await userEvent.click(addBlock);

    await back();
    await answer(/keep editing/i);
    expect(screen.getByRole('region', { name: 'Block 1' })).toBeVisible();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await back();
    await answer(/discard/i);
    expect(await screen.findByText('Insights page')).toBeInTheDocument();
    expect((await storage.getSession(sessionId))?.blocks).toEqual([]);
  });

  it('saves, and then goes where the user was heading', async () => {
    const { storage, addBlock, back } = await open();
    await userEvent.click(addBlock);
    await back();
    await answer(/save session/i);

    expect(await screen.findByText('Insights page')).toBeInTheDocument();
    expect((await storage.getSession(sessionId))?.blocks).toHaveLength(1);
  });

  it('stays, with the edits, when that save fails, and asks again', async () => {
    const { storage, addBlock, back } = await open();
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(storage, 'saveSession').mockRejectedValueOnce(new Error('no'));
    await userEvent.click(addBlock);
    await back();
    await answer(/save session/i);

    expect(await screen.findByText(/couldn't save/i)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Block 1' })).toBeVisible();
    await back();
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });

  it('counts a title still being typed, going back or reloading', async () => {
    const { storage, back } = await open();
    const type = async (name: string) => {
      await userEvent.click(
        within(screen.getByRole('main')).getAllByTitle('Rename')[0]!,
      );
      await userEvent.keyboard(name);
    };
    await type('Legs');
    let held = false;
    act(() => {
      held = reloadIsHeld();
    });
    expect(held).toBe(true);
    await type('Push');
    await back();
    await answer(/save session/i);
    expect(await screen.findByText('Insights page')).toBeInTheDocument();
    expect((await storage.getSession(sessionId))?.name).toBe('Push');
  });

  it('has the browser hold a reload back only while there are edits', async () => {
    const { addBlock } = await open();
    await userEvent.click(addBlock);
    expect(reloadIsHeld()).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: /^undo/i }));
    expect(reloadIsHeld()).toBe(false);
  });

  it('asks nothing after "Save session", and goes to the diary', async () => {
    const { addBlock } = await open();
    await userEvent.click(addBlock);
    await userEvent.click(screen.getByRole('button', { name: 'Save session' }));
    expect(await screen.findByText('Diary page')).toBeInTheDocument();
    expect(reloadIsHeld()).toBe(false);
  });
});

describe('SessionDetailScreen with another window (spec 023)', () => {
  const id = 'sess-two-windows' as SessionId;
  const exerciseId = 'ex-two-windows' as ExerciseId;
  const loaded = createSession({
    id,
    dateTime: '2026-09-11T10:00:00.000Z',
    name: 'Leg day',
    notes: '',
    blocks: [
      createBlock({
        type: 'straightSets',
        exercises: [{ exerciseId, notes: '', sets: [] }],
      }),
    ],
  });
  let storage: InMemoryStorage;

  async function openAndEdit() {
    storage = new InMemoryStorage();
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(loaded);
    useStorageAccess.getState().configure(storage);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <MemoryDataRouter initialEntries={[`/diary/${id}`]}>
        <Routes>
          <Route path="/diary" element={<p>The diary</p>} />
          <Route path="/diary/:sessionId" element={<SessionDetailScreen />} />
        </Routes>
      </MemoryDataRouter>,
    );
    await screen.findByRole('heading', { name: 'Squat' });
    await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
  }
  const save = () =>
    userEvent.click(screen.getByRole('button', { name: 'Save session' }));
  const choose = (name: string) =>
    userEvent.click(screen.getByRole('button', { name }));

  afterEach(() => vi.restoreAllMocks());

  it('asks before writing over a change made elsewhere, and keeps this version when asked', async () => {
    await openAndEdit();
    await storage.saveSession({ ...loaded, name: 'Renamed elsewhere' });

    await save();
    await screen.findByRole('alertdialog', {
      name: 'Changed in another window',
    });
    expect((await storage.getSession(id))?.name).toBe('Renamed elsewhere');

    await choose('Keep my version');
    await screen.findByText('The diary');
    const stored = await storage.getSession(id);
    expect(stored?.name).toBe('Leg day');
    expect(stored?.blocks).toHaveLength(2);
  });

  it('shows the other version when asked, writing nothing', async () => {
    await openAndEdit();
    const theirs = { ...loaded, name: 'Renamed elsewhere' };
    await storage.saveSession(theirs);

    await save();
    await screen.findByRole('alertdialog');
    await choose('Use the other version');

    expect(
      screen.getByRole('heading', { name: /Renamed elsewhere/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(await storage.getSession(id)).toEqual(theirs);
  });

  it('keeps the edits on screen with "Keep editing"', async () => {
    await openAndEdit();
    await storage.saveSession({ ...loaded, name: 'Renamed elsewhere' });

    await save();
    await screen.findByRole('alertdialog');
    await choose('Keep editing');

    expect(screen.getByRole('region', { name: 'Block 2' })).toBeInTheDocument();
    expect((await storage.getSession(id))?.name).toBe('Renamed elsewhere');
  });

  it.each([
    ['Save it again', 2],
    ['Leave it deleted', 0],
  ])(
    'does not bring back a workout deleted elsewhere without asking: %s',
    async (choice, blocks) => {
      await openAndEdit();
      await storage.deleteSession(id);

      await save();
      await screen.findByRole('alertdialog', {
        name: 'Deleted in another window',
      });
      expect(await storage.getSession(id)).toBeUndefined();

      await choose(choice);
      await screen.findByText('The diary');
      expect((await storage.getSession(id))?.blocks.length ?? 0).toBe(blocks);
    },
  );

  it('keeps an exercise deleted elsewhere when this version is kept', async () => {
    await openAndEdit();
    await storage.deleteExerciseCascade(exerciseId);

    await save();
    await screen.findByRole('alertdialog');
    await choose('Keep my version');
    await screen.findByText('The diary');

    expect((await storage.getExercise(exerciseId))?.canonicalName).toBe(
      'Squat',
    );
  });
});
