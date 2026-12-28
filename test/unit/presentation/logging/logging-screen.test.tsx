import { useStorageDurabilityStore } from '@/application/storage-durability-store';
import { InMemoryStorageDurability } from '../../../support/storage-durability';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { LoggingScreen } from '@/presentation/logging/logging-screen';
import { useLoggingSession } from '@/application/logging/logging-store';
import type { ExerciseId } from '@/domain/ids';
import { fileSystemStatus, InMemoryStorage } from '../../../support';

function renderAtLog() {
  return render(
    <MemoryRouter initialEntries={['/log']}>
      <Routes>
        <Route path="/log" element={<LoggingScreen />} />
        <Route path="/diary" element={<div>Diary screen</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** The "Add exercise to block" button of the block with this name. */
function addExerciseButton(blockName: string): HTMLElement {
  return within(screen.getByRole('region', { name: blockName })).getByRole(
    'button',
    { name: 'Add exercise to block' },
  );
}

describe('LoggingScreen (FR-001)', () => {
  it('calls initialize on mount and renders the restored/created draft with no loading spinner', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    render(
      <MemoryRouter>
        <LoggingScreen />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/session date & time/i)).toBeInTheDocument();
    });

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
  });

  it('opens with one default block (Block 1) already present, ready to add exercises to (ADR-0011)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    render(
      <MemoryRouter>
        <LoggingScreen />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Block 1')).toBeInTheDocument();
    });
    expect(
      screen.getByRole('button', { name: 'Block 1 actions' }),
    ).toBeInTheDocument();
    expect(addExerciseButton('Block 1')).toBeInTheDocument();
    // No separate top-level "Add exercise" control any more — every
    // exercise goes through a block's own footer control.
    expect(
      screen.queryByRole('button', { name: 'Add exercise' }),
    ).not.toBeInTheDocument();
  });

  it('names the workout from the title, keeps it in the draft and registers it (ADR-0031)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    renderAtLog();

    await userEvent.click(
      await screen.findByRole('button', { name: 'New session' }),
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Workout name' }),
      'Push day{Enter}',
    );
    expect(
      screen.getByRole('heading', { name: 'Push day' }),
    ).toBeInTheDocument();
    // FR-024: a name alone is not worth a draft.
    expect(await storage.getDraft()).toBeUndefined();

    await userEvent.click(addExerciseButton('Block 1'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Dips',
    );
    await userEvent.click(screen.getByText('Create "Dips"'));
    await waitFor(async () => {
      expect((await storage.getDraft())?.name).toBe('Push day');
    });

    // Spec 019 FR-006: the browser is asked to keep the data by this tap,
    // not before.
    const durability = new InMemoryStorageDurability();
    useStorageDurabilityStore.getState().configure(durability);
    await userEvent.click(screen.getByRole('button', { name: 'Log workout' }));
    await screen.findByText('Diary screen');
    expect(durability.requests).toBe(1);
    const [session] = await storage.listSessions({
      from: '0000-01-01T00:00:00.000Z',
      to: '9999-12-31T23:59:59.999Z',
    });
    expect(session?.name).toBe('Push day');
  });

  it('lets a user find/create an exercise and log a set end to end', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    render(
      <MemoryRouter>
        <LoggingScreen />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(addExerciseButton('Block 1')).toBeInTheDocument();
    });
    await userEvent.click(addExerciseButton('Block 1'));

    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Back squat',
    );
    await userEvent.click(screen.getByText('Create "Back squat"'));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Back squat' }),
      ).toBeInTheDocument();
    });

    await userEvent.type(
      screen.getByRole('spinbutton', { name: /weight/i }),
      '60',
    );
    await userEvent.type(
      screen.getByRole('spinbutton', { name: /^reps$/i }),
      '5',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add set' }));

    await waitFor(async () => {
      const draft = await storage.getDraft();
      expect(draft?.blocks[0]?.exercises[0]?.sets).toHaveLength(1);
    });
  });

  it('marks only the most recently committed set for the entrance animation, not ones already in the list (Copilot review, PR #22)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    const { container } = render(
      <MemoryRouter>
        <LoggingScreen />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(addExerciseButton('Block 1')).toBeInTheDocument();
    });
    await userEvent.click(addExerciseButton('Block 1'));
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

    await userEvent.type(
      screen.getByRole('spinbutton', { name: /weight/i }),
      '60',
    );
    await userEvent.type(
      screen.getByRole('spinbutton', { name: /^reps$/i }),
      '5',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add set' }));
    await waitFor(async () => {
      const draft = await storage.getDraft();
      expect(draft?.blocks[0]?.exercises[0]?.sets).toHaveLength(1);
    });

    // Confirming the first set collapsed the form to a "+ Add set" button
    // (ADR-0010) — a fresh SetRow mounts once it's reopened, pre-filled
    // from the previous set (FR-008). One further edit (a different rep
    // count, so FR-025's identical-within-1s debounce doesn't treat this
    // as a repeat of the same commit) plus Confirm logs this second set,
    // which must move the animation marker to it instead of leaving (or
    // also adding) it on the first.
    await userEvent.click(screen.getByRole('button', { name: 'Add set' }));
    const repsField = screen.getByRole('spinbutton', { name: /^reps$/i });
    await userEvent.clear(repsField);
    await userEvent.type(repsField, '6');
    await userEvent.click(screen.getByRole('button', { name: 'Add set' }));
    // One `waitFor`, not two: the animation marker is intentionally
    // consumed once the marked row's own entrance animation ends (or
    // immediately under reduced motion), so asserting the DOM in a
    // separate, later `waitFor` would race that cleanup. Checking both the
    // storage write and the marked row in the same callback means this
    // only "passes" at the earliest instant sets.length is 2 — the same
    // synchronous update that sets the marker in the first place.
    await waitFor(async () => {
      const draft = await storage.getDraft();
      expect(draft?.blocks[0]?.exercises[0]?.sets).toHaveLength(2);

      const summaries = container.querySelectorAll('.set-summary');
      const marked = container.querySelectorAll('.set-summary--new');
      expect(summaries).toHaveLength(2);
      expect(marked).toHaveLength(1);
      // The newest set is always appended last.
      expect(marked[0]).toBe(summaries[summaries.length - 1]);
    });
  });

  it('"Add block" appends a second, independent block (Block 2) alongside the default Block 1', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    render(
      <MemoryRouter>
        <LoggingScreen />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Block 1')).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Add block' }));

    await waitFor(() => {
      expect(screen.getByText('Block 2')).toBeInTheDocument();
    });
    // Still unnamed, still explicitly created: FR-2 requires it to show
    // its position label and stay renameable/deletable.
    expect(
      screen.getByRole('button', { name: 'Block 2 actions' }),
    ).toBeInTheDocument();

    await userEvent.click(addExerciseButton('Block 2'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Overhead press',
    );
    await userEvent.click(screen.getByText('Create "Overhead press"'));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Overhead press' }),
      ).toBeInTheDocument();
    });

    // The block this exercise landed in must still be a real block, not
    // a bare/chrome-less one, even though it's unnamed and now non-empty.
    expect(screen.getByText('Block 2')).toBeInTheDocument();
  });

  it("reorders blocks via a block's own Move up/Move down menu items (ADR-0013)", async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    render(
      <MemoryRouter>
        <LoggingScreen />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Block 1')).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
    await waitFor(() => {
      expect(screen.getByText('Block 2')).toBeInTheDocument();
    });
    const [firstId, secondId] =
      useLoggingSession.getState().draft?.blocks.map((b) => b.id) ?? [];

    // Block 1 can't move up (it's already first).
    await userEvent.click(
      screen.getByRole('button', { name: 'Block 1 actions' }),
    );
    expect(screen.getByRole('button', { name: 'Move up' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');

    await userEvent.click(
      screen.getByRole('button', { name: 'Block 2 actions' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Move up' }));

    await waitFor(() => {
      const draft = useLoggingSession.getState().draft;
      expect(draft?.blocks.map((b) => b.id)).toEqual([secondId, firstId]);
    });
  });

  it('the default block (Block 1) keeps its header/controls even after its only exercise is deleted (ADR-0011: no more chrome-less/"loose" rendering)', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    render(
      <MemoryRouter>
        <LoggingScreen />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(addExerciseButton('Block 1')).toBeInTheDocument();
    });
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
    expect(screen.getByText('Block 1')).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Lat pulldown actions' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Delete exercise' }),
    );

    // Now empty, but still a real block: Block 1 and its rename/delete
    // controls stay visible, unlike the old "loose" container.
    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: 'Lat pulldown' }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText('Block 1')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Block 1 actions' }),
    ).toBeInTheDocument();
  });
});

describe('LoggingScreen "Log workout" (FR-027; ADR-0009, ADR-0011, ADR-0012)', () => {
  it('stays visible but disabled while the active draft has no exercise (an empty default block is not content), and enables once one is added', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    renderAtLog();

    await waitFor(() => {
      expect(addExerciseButton('Block 1')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Log workout' })).toBeDisabled();

    await userEvent.click(addExerciseButton('Block 1'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Back squat',
    );
    await userEvent.click(screen.getByText('Create "Back squat"'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Log workout' })).toBeEnabled();
    });
  });

  it('registers the workout, clears the stored draft, and navigates to the diary', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    renderAtLog();

    await waitFor(() => {
      expect(addExerciseButton('Block 1')).toBeInTheDocument();
    });
    await userEvent.click(addExerciseButton('Block 1'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Back squat',
    );
    await userEvent.click(screen.getByText('Create "Back squat"'));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Back squat' }),
      ).toBeInTheDocument();
    });
    await userEvent.type(
      screen.getByRole('spinbutton', { name: /^reps$/i }),
      '5',
    );

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Log workout' }),
      ).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Log workout' }));

    await waitFor(() => {
      expect(screen.getByText('Diary screen')).toBeInTheDocument();
    });
    expect(await storage.getDraft()).toBeUndefined();
    const sessions = await storage.listSessions({
      from: '2000-01-01',
      to: '2100-01-01',
    });
    expect(sessions).toHaveLength(1);
    // ADR-0025: the save is celebrated once, and its flag consumed.
    expect(document.querySelectorAll('.celebration-notice')).toHaveLength(1);
    expect(useLoggingSession.getState().justRegisteredWorkout).toBe(false);
  });

  it('does not celebrate a workout that is not stored durably', async () => {
    document.body.replaceChildren();
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    const { registerWorkout } = useLoggingSession.getState();
    useLoggingSession.setState({
      registerWorkout: () => Promise.resolve(true),
    });
    try {
      renderAtLog();
      await waitFor(() => {
        expect(addExerciseButton('Block 1')).toBeInTheDocument();
      });
      await userEvent.click(addExerciseButton('Block 1'));
      await userEvent.type(
        screen.getByPlaceholderText(/search or create an exercise/i),
        'Back squat',
      );
      await userEvent.click(screen.getByText('Create "Back squat"'));
      const log = screen.getByRole('button', { name: 'Log workout' });
      await waitFor(() => expect(log).toBeEnabled());

      await userEvent.click(log);

      await waitFor(() => {
        expect(screen.getByText('Diary screen')).toBeInTheDocument();
      });
      expect(document.querySelector('.celebration-notice')).toBeNull();
    } finally {
      useLoggingSession.setState({ registerWorkout });
    }
  });

  it('stays on the form when nothing was registered (spec 014 FR-006)', async () => {
    document.body.replaceChildren();
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    const original = useLoggingSession.getState().registerWorkout;
    const registerWorkout = vi.fn(() => Promise.resolve(false));
    useLoggingSession.setState({ registerWorkout });
    try {
      renderAtLog();
      await waitFor(() => {
        expect(addExerciseButton('Block 1')).toBeInTheDocument();
      });
      await userEvent.click(addExerciseButton('Block 1'));
      await userEvent.type(
        screen.getByPlaceholderText(/search or create an exercise/i),
        'Back squat',
      );
      await userEvent.click(screen.getByText('Create "Back squat"'));
      const log = screen.getByRole('button', { name: 'Log workout' });
      await waitFor(() => expect(log).toBeEnabled());

      await userEvent.click(log);

      await waitFor(() => expect(registerWorkout).toHaveBeenCalled());
      expect(screen.queryByText('Diary screen')).not.toBeInTheDocument();
      expect(log).toBeInTheDocument();
    } finally {
      useLoggingSession.setState({ registerWorkout: original });
    }
  });
});

describe('LoggingScreen pending-draft recovery banner (FR-024, FR-028; ADR-0009, ADR-0011)', () => {
  it('offers Recover/Discard for a stored draft, blocks new content until resolved, and Recover fills the form', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addBlock('Legs', 'straightSets');
    // An empty block alone is not content worth persisting (ADR-0011) —
    // add an exercise too, so this draft actually gets offered back.
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    // Re-initialize (as a fresh mount of this screen would) so the block
    // just added is offered back as a pending draft rather than active.
    await useLoggingSession.getState().initialize();

    renderAtLog();

    await waitFor(() => {
      expect(
        screen.getByText(/unregistered workout from a previous visit/i),
      ).toBeInTheDocument();
    });
    // The active (fresh) draft's own default block still renders, but its
    // "Add exercise" control must stay unavailable while unresolved.
    expect(
      screen.queryByRole('button', { name: /add exercise to/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Add block' }),
    ).not.toBeInTheDocument();
    // ADR-0012: "Log workout" itself stays visible, never hidden, but is
    // disabled while the recovery banner is unresolved.
    expect(screen.getByRole('button', { name: 'Log workout' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Recover' }));

    await waitFor(() => {
      expect(screen.getByText('Legs')).toBeInTheDocument();
    });
    expect(
      screen.queryByText(/unregistered workout from a previous visit/i),
    ).not.toBeInTheDocument();
  });

  it('Discard removes the stored draft and leaves the active form empty', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addBlock('Legs', 'straightSets');
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    await useLoggingSession.getState().initialize();

    renderAtLog();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Discard' }),
      ).toBeInTheDocument();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));

    await waitFor(() => {
      expect(
        screen.queryByText(/unregistered workout from a previous visit/i),
      ).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Legs')).not.toBeInTheDocument();
    expect(await storage.getDraft()).toBeUndefined();
  });
});

describe('LoggingScreen header Undo (ADR-0026)', () => {
  it('walks back every change, one tap at a time', async () => {
    const storage = new InMemoryStorage();
    useLoggingSession.getState().configure(storage);
    // The store is a module singleton: drop undo entries earlier tests left
    // pending so this one starts with nothing to undo.
    useLoggingSession.setState({ undoStack: [], history: [] });
    renderAtLog();

    const undoButton = await screen.findByRole('button', {
      name: /^undo \(nothing to undo\)$/i,
    });
    expect(undoButton).toBeDisabled();

    await userEvent.click(addExerciseButton('Block 1'));
    await userEvent.type(
      screen.getByPlaceholderText(/search or create an exercise/i),
      'Lat pulldown',
    );
    await userEvent.click(screen.getByText('Create "Lat pulldown"'));
    await screen.findByRole('heading', { name: 'Lat pulldown' });

    await userEvent.type(
      screen.getByRole('spinbutton', { name: /^reps$/i }),
      '8',
    );
    await userEvent.type(
      screen.getByRole('spinbutton', { name: /weight/i }),
      '60{Enter}',
    );
    await userEvent.click(
      await screen.findByRole('button', { name: /delete 8 x 60kg/i }),
    );
    expect(
      screen.queryByRole('button', { name: /delete 8 x 60kg/i }),
    ).not.toBeInTheDocument();

    const enabledUndo = screen.getByRole('button', {
      name: 'Undo: Set deleted',
    });
    expect(enabledUndo).toBeEnabled();
    await userEvent.click(enabledUndo);

    expect(
      await screen.findByRole('button', { name: /delete 8 x 60kg/i }),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Undo: Set added' }),
    );
    expect(
      screen.queryByRole('button', { name: /delete 8 x 60kg/i }),
    ).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Undo: Exercise added' }),
    );
    expect(
      screen.queryByRole('heading', { name: 'Lat pulldown' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^undo \(nothing to undo\)$/i }),
    ).toBeDisabled();
  });
});

describe('Log workout when it cannot be saved (spec 014 FR-005/FR-006)', () => {
  const celebration = () => document.querySelector('.celebration-notice');
  afterEach(() => {
    vi.restoreAllMocks();
    celebration()?.remove();
  });

  async function openWithExercise(storage: InMemoryStorage) {
    useLoggingSession.setState({ draft: undefined, pendingDraft: undefined });
    useLoggingSession.getState().configure(storage);
    renderAtLog();
    await screen.findByText('Block 1');
    await act(() =>
      useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId),
    );
  }
  const logWorkout = () =>
    userEvent.click(screen.getByRole('button', { name: 'Log workout' }));

  it('stays on the form, says so, and works on a second tap', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const storage = new InMemoryStorage();
    await openWithExercise(storage);
    vi.spyOn(storage, 'logDraft').mockRejectedValueOnce(new Error('no'));

    await logWorkout();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your workout wasn’t logged. It’s still here.',
    );
    expect(celebration()).toBeNull();

    await logWorkout();
    expect(await screen.findByText('Diary screen')).toBeInTheDocument();
    expect(celebration()).not.toBeNull();
  });

  it('does not celebrate a workout that is only in memory', async () => {
    const storage = new InMemoryStorage();
    storage.getStorageStatus = () =>
      Promise.resolve(fileSystemStatus({ unsavedChanges: true }));
    await openWithExercise(storage);

    await logWorkout();
    expect(await screen.findByText('Diary screen')).toBeInTheDocument();
    expect(celebration()).toBeNull();
  });

  it('offers to save a change again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const storage = new InMemoryStorage();
    vi.spyOn(storage, 'saveDraft').mockRejectedValueOnce(new Error('no'));
    await openWithExercise(storage);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your last change wasn’t saved',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    );
    expect(await storage.getDraft()).toBeDefined();
  });
});

describe('Log a session with another window (spec 023)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useLoggingSession.setState({ saveFailure: undefined });
  });

  it('says another window changed the workout and offers both versions', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const storage = new InMemoryStorage();
    useLoggingSession.setState({ draft: undefined, pendingDraft: undefined });
    useLoggingSession.getState().configure(storage);
    renderAtLog();
    await screen.findByText('Block 1');
    const add = () =>
      act(() =>
        useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId),
      );
    await add();
    const stored = (await storage.getDraft())!;
    await storage.saveDraft({
      ...stored,
      lastEditedAt: '2030-01-01T00:00:00.000Z',
    });

    await add();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'This workout was changed in another window. What’s on screen isn’t saved. It’s still here.',
    );
    expect(screen.getByRole('button', { name: 'Log workout' })).toBeDisabled();

    await userEvent.click(
      within(alert).getByRole('button', { name: 'Keep this one' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    );
    expect((await storage.getDraft())?.blocks[0]?.exercises).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Log workout' })).toBeEnabled();
  });
});
