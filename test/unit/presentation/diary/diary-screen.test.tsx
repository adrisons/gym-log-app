import { describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { DiaryScreen } from '@/presentation/diary/diary-screen';
import { useStorageAccess } from '@/application/storage-access';
import { useDeletedWorkouts } from '@/application/diary/deleted-workouts-store';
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
    const today = new Date();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      `${today.toLocaleString('en-US', { month: 'long' })} ${today.getFullYear()}`,
    );
    expect(
      screen.getByText(today.toLocaleString('en-US', { weekday: 'short' })),
    ).toBeInTheDocument();
  });

  it('shows every session of a long diary, and every match of a search, with no user action (ADR-0032)', async () => {
    const storage = new InMemoryStorage();
    for (const [id, canonicalName] of [
      ['ex-squat', 'Squat'],
      ['ex-row', 'Barbell row'],
    ] as const) {
      await storage.saveExercise({
        id: id as ExerciseId,
        canonicalName,
        aliases: [],
        defaultLoadType: 'weight',
        defaultVolumeKind: 'reps',
        trackEffort: false,
        unilateral: false,
        discipline: 'Strength',
      });
    }
    const start = Date.parse('2026-01-01T10:00:00.000Z');
    for (let day = 0; day < 200; day += 1) {
      await seedSession(
        storage,
        `s${day}`,
        new Date(start + day * 86_400_000).toISOString(),
        (day % 2 ? 'ex-row' : 'ex-squat') as ExerciseId,
      );
    }
    useStorageAccess.getState().configure(storage);
    const { container } = render(
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );
    const cards = () => container.querySelectorAll('[data-scrub-label]').length;

    await waitFor(() => expect(cards()).toBe(200));

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'squat' },
    });
    await waitFor(() => expect(cards()).toBe(100));
  });

  it('renders sessions grouped by month with a one-line summary', async () => {
    const storage = new InMemoryStorage();
    const exerciseId = 'ex-1' as ExerciseId;
    await storage.saveExercise({
      id: exerciseId,
      canonicalName: 'Squat',
      aliases: [],
      category: { name: 'Legs', color: 'blue' },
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
    // what the workout was made of (spec 016).
    expect(screen.getByText('Legs 100%')).toBeInTheDocument();
    expect(screen.queryByText(/movement/i)).not.toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument();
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

    expect(screen.getByRole('button', { name: 'Select' })).not.toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(
      container.querySelector('.diary-screen__session-row svg'),
    ).toBeNull();
    expect(screen.getByText('0 sessions selected')).toBeInTheDocument();
    // The bar takes "Select"'s place, above the list (ADR-0027).
    expect(
      screen.queryByRole('button', { name: 'Select' }),
    ).not.toBeInTheDocument();
    expect(
      screen
        .getByRole('toolbar')
        .compareDocumentPosition(container.querySelector('ul')!),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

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
    expect(screen.getByRole('button', { name: 'Select' })).toHaveFocus();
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
      await vi.waitFor(async () => {
        expect(
          await storage.listSessions({
            from: '0000-01-01T00:00:00.000Z',
            to: '9999-12-31T23:59:59.999Z',
          }),
        ).toHaveLength(0);
      });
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
  it('shows no bar when no exercise has a category (spec 016)', async () => {
    const storage = new InMemoryStorage();
    for (const id of ['ex-1', 'ex-2']) {
      await storage.saveExercise({
        id: id as ExerciseId,
        canonicalName: id,
        aliases: [],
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

    await screen.findByText('ex-1, ex-2');
    expect(document.querySelector('.category-bar')).toBeNull();
    expect(screen.queryByText(/no category/i)).not.toBeInTheDocument();
  });

  it('offers to undo a deletion made before it opened, and brings the workout back (spec 022 FR-001/003)', async () => {
    const storage = new InMemoryStorage();
    await seedSession(
      storage,
      's1',
      '2026-09-11T10:00:00.000Z',
      'ex-1' as ExerciseId,
    );
    useStorageAccess.getState().configure(storage);
    const session = (await storage.getSession('s1' as SessionId))!;
    await useDeletedWorkouts.getState().remove(storage, [session]);
    render(
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );

    await screen.findByText(/no sessions logged yet/i);
    expect(screen.getByText('1 session deleted')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(
      await screen.findByRole('link', { name: /11 Sep/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText('1 session deleted')).not.toBeInTheDocument();
  });

  it('shows a deleted workout that was stored again since, as an import does (spec 022)', async () => {
    const storage = new InMemoryStorage();
    await seedSession(
      storage,
      's1',
      '2026-09-11T10:00:00.000Z',
      'ex-1' as ExerciseId,
    );
    useStorageAccess.getState().configure(storage);
    const session = (await storage.getSession('s1' as SessionId))!;
    await useDeletedWorkouts.getState().remove(storage, [session]);
    await storage.saveSession(session);
    render(
      <MemoryRouter>
        <DiaryScreen />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('link', { name: /11 Sep/i }),
    ).toBeInTheDocument();
  });
});
