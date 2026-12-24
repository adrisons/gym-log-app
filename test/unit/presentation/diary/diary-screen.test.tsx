import { describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DiaryScreen } from '@/presentation/diary/diary-screen';
import { useStorageAccess } from '@/application/storage-access';
import { useLoggingSession } from '@/application/logging/logging-store';
import { REWARD_ANIMATION_MS } from '@/presentation/design/tokens';
import { createSession } from '@/domain/session';
import { createBlock } from '@/domain/block';
import { createSet } from '@/domain/set';
import { createLoad } from '@/domain/load';
import { createVolume } from '@/domain/volume';
import type { ExerciseId, SessionId } from '@/domain/ids';
import { InMemoryStorage } from '../../../support';

async function seedSession(
  storage: InMemoryStorage,
  id: string,
  dateTime: string,
  exerciseId: ExerciseId,
) {
  await storage.saveSession(
    createSession({
      id: id as SessionId,
      dateTime,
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
                  load: createLoad({ kind: 'weight', value: 100, unit: 'kg' }),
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
}

describe('DiaryScreen (FR-001..006)', () => {
  it('shows the empty state when no sessions have been logged', async () => {
    const storage = new InMemoryStorage();
    useStorageAccess.getState().configure(storage);
    render(
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/no sessions logged yet/i)).toBeInTheDocument();
    });
  });

  it('renders sessions grouped by month with a one-line summary', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      movementPattern: 'squat',
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
    await storage.saveSession(
      createSession({
        id: 's1' as SessionId,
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
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Squat')).toBeInTheDocument();
    });
    // ADR-0011: the one-line summary no longer shows a set count — just
    // the kind-of-work label derived from the exercise's movement pattern.
    expect(screen.getByText('Movement: squat')).toBeInTheDocument();
    expect(screen.queryByText(/\d+ sets?/)).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'September 2026' }),
    ).toBeInTheDocument();
  });

  it('shows a "Log session" floating action linking to /log, not a persistent nav tab (FR-1)', async () => {
    const storage = new InMemoryStorage();
    useStorageAccess.getState().configure(storage);
    render(
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/no sessions logged yet/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /log session/i })).toHaveAttribute(
      'href',
      '/log',
    );
  });

  it('is not selecting until "Select" is pressed, not even on a long press', async () => {
    const storage = new InMemoryStorage();
    await seedSession(
      storage,
      's1',
      '2026-09-11T10:00:00.000Z',
      'ex-1' as ExerciseId,
    );
    useStorageAccess.getState().configure(storage);
    render(
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );
    const link = await screen.findByRole('link', { name: /11 Sep/i });

    vi.useFakeTimers();
    try {
      fireEvent.pointerDown(link);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      fireEvent.pointerUp(link);
    } finally {
      vi.useRealTimers();
    }

    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Select' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('while selecting, each card is only a toggle: no link, chevron or FAB', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    await seedSession(storage, 's1', '2026-09-11T10:00:00.000Z', exerciseId);
    await seedSession(storage, 's2', '2026-09-10T10:00:00.000Z', exerciseId);
    useStorageAccess.getState().configure(storage);
    const { container } = render(
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );
    await screen.findByRole('link', { name: /11 Sep/i });

    fireEvent.click(screen.getByRole('button', { name: 'Select' }));

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(
      container.querySelector('.diary-screen__session-row svg'),
    ).toBeNull();
    expect(screen.getByText('0 sessions selected')).toBeInTheDocument();

    const first = screen.getByRole('button', { name: /11 Sep/i });
    fireEvent.click(first);
    expect(first).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /10 Sep/i }));
    expect(screen.getByText('2 sessions selected')).toBeInTheDocument();

    // Deselecting everything stays in select mode; Cancel leaves it.
    fireEvent.click(first);
    fireEvent.click(screen.getByRole('button', { name: /10 Sep/i }));
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Sep/i })).toHaveLength(2);
  });

  it('deleting a selection removes it and Undo restores it exactly (FR-6, FR-004)', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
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
    await seedSession(storage, 's1', '2026-09-11T10:00:00.000Z', exerciseId);
    useStorageAccess.getState().configure(storage);

    vi.useFakeTimers();
    try {
      render(
        <MemoryRouter>
          <DiaryScreen />
        </MemoryRouter>,
      );

      await vi.waitFor(() => {
        expect(
          screen.getByRole('link', { name: /squat/i }),
        ).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Select' }));
      fireEvent.click(screen.getByRole('button', { name: /squat/i }));

      fireEvent.click(screen.getByRole('button', { name: /delete/i }));

      await vi.waitFor(() => {
        expect(
          screen.queryByRole('link', { name: /squat/i }),
        ).not.toBeInTheDocument();
      });
      expect(
        await storage.listSessions({
          from: '0000-01-01T00:00:00.000Z',
          to: '9999-12-31T23:59:59.999Z',
        }),
      ).toHaveLength(0);
      expect(screen.getByText(/1 session deleted/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^undo$/i }));

      await vi.waitFor(() => {
        expect(
          screen.getByRole('link', { name: /squat/i }),
        ).toBeInTheDocument();
      });
      expect(
        await storage.listSessions({
          from: '0000-01-01T00:00:00.000Z',
          to: '9999-12-31T23:59:59.999Z',
        }),
      ).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the save-acknowledgement toast once when justRegisteredWorkout is set, and clears it so a remount does not replay it (ADR-0008/design.md §1.1 regression)', async () => {
    const storage = new InMemoryStorage();
    useStorageAccess.getState().configure(storage);
    useLoggingSession.getState().configure(storage);
    await useLoggingSession.getState().initialize();
    await useLoggingSession.getState().addExerciseEntry('ex-1' as ExerciseId);
    const entryId =
      useLoggingSession.getState().draft!.blocks[0]!.exercises[0]!.id;
    await useLoggingSession.getState().addSet(entryId, {
      volume: { kind: 'reps', count: 5 },
      load: { kind: 'none' },
      setKind: 'working',
    });
    await useLoggingSession.getState().registerWorkout();
    expect(useLoggingSession.getState().justRegisteredWorkout).toBe(true);

    vi.useFakeTimers();
    let unmount: () => void;
    try {
      ({ unmount } = render(
        <MemoryRouter>
          <DiaryScreen />
        </MemoryRouter>,
      ));

      await vi.waitFor(() => {
        expect(screen.getByText(/session saved/i)).toBeInTheDocument();
      });

      // The toast clears the flag only once it actually self-dismisses
      // (`onDismiss`), not the instant it renders — a debounced commit
      // (ADR-0007) can still be pending when this screen first mounts, so
      // the flag must stay reactive/live for as long as the toast itself
      // could plausibly still appear.
      expect(useLoggingSession.getState().justRegisteredWorkout).toBe(true);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(REWARD_ANIMATION_MS);
      });
      // Consumed once — the store no longer thinks a fresh visit just
      // registered a workout, so a later remount of this same route won't
      // replay the toast for a visit that never happened.
      expect(useLoggingSession.getState().justRegisteredWorkout).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    unmount!();

    render(
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );
    // registerWorkout() above did create a Session, so this remount lists
    // it — the acknowledgement toast is what must not replay, not the
    // session itself.
    await waitFor(() => {
      expect(
        screen.queryByText(/no sessions logged yet/i),
      ).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/session saved/i)).not.toBeInTheDocument();
  });

  it('shows the day in the card’s square and the workout name as its title, without repeating the date (ADR-0022)', async () => {
    const storage = new InMemoryStorage();
    await storage.saveSession(
      createSession({
        id: 'named' as SessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        name: 'Push day',
        notes: '',
        blocks: [],
      }),
    );
    await storage.saveSession(
      createSession({
        id: 'unnamed' as SessionId,
        dateTime: '2026-09-10T10:00:00.000Z',
        notes: '',
        blocks: [],
      }),
    );
    useStorageAccess.getState().configure(storage);
    const { container } = render(
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );

    await screen.findByText('Push day');
    expect(
      container.querySelectorAll('.diary-screen__session-link-name'),
    ).toHaveLength(1);
    expect(screen.getByText('Push day')).toHaveClass(
      'diary-screen__session-link-name',
    );
    // The square holds the day of the month; the date itself is only there
    // for assistive tech.
    expect(
      container.querySelector('.diary-screen__session-day'),
    ).toHaveTextContent('11');
    expect(screen.getByText('11 Sep 2026')).toHaveClass(
      'diary-screen__sr-only',
    );
    expect(screen.getByText(/reached the end/i)).toBeInTheDocument();
  });
  it('spells out only the exact "hinge" movement pattern', async () => {
    const storage = new InMemoryStorage();
    for (const [id, movementPattern] of [
      ['ex-1', 'hinge'],
      ['ex-2', 'single-leg hip hinge'],
    ] as const) {
      await storage.saveExercise({
        id: id as ExerciseId,
        canonicalName: id,
        aliases: [],
        movementPattern,
        defaultLoadType: 'weight',
        defaultVolumeKind: 'reps',
        trackEffort: false,
        unilateral: false,
        discipline: 'Strength',
      });
    }
    await storage.saveSession(
      createSession({
        id: 's1' as SessionId,
        dateTime: '2026-09-11T10:00:00.000Z',
        notes: '',
        blocks: [
          createBlock({
            type: 'straightSets',
            exercises: ['ex-1', 'ex-2'].map((id) => ({
              exerciseId: id as ExerciseId,
              notes: '',
              sets: [],
            })),
          }),
        ],
      }),
    );
    useStorageAccess.getState().configure(storage);
    render(
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Movement: hip hinge, single-leg hip hinge'),
    ).toBeInTheDocument();
  });
});
