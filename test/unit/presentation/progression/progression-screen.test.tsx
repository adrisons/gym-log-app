import { describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProgressionScreen } from '@/presentation/progression/progression-screen';
import { HeaderNav } from '@/presentation/nav/header-nav';
import { ScreenTitleProvider } from '@/presentation/nav/screen-title';
import { FULL_RANGE } from '@/application/date-range';
import { useStorageAccess } from '@/application/storage-access';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { createSession } from '@/domain/session';
import { createBlock } from '@/domain/block';
import { createSet } from '@/domain/set';
import { createLoad } from '@/domain/load';
import { createVolume } from '@/domain/volume';
import type { Load } from '@/domain/load';
import type { Volume } from '@/domain/volume';
import type { ExerciseId, SessionId } from '@/domain/ids';
import { InMemoryStorage } from '../../../support';

const exerciseId = 'ex-1' as ExerciseId;
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) =>
  new Date(Date.now() - days * DAY).toISOString();

const kg = (value: number): Load => ({ kind: 'weight', value, unit: 'kg' });
const reps = (count: number): Volume => ({ kind: 'reps', count });

async function openDetail(
  sessions: { dateTime: string; load: Load; volume: Volume }[],
  {
    inCatalogue = true,
    state,
  }: { inCatalogue?: boolean; state?: unknown } = {},
) {
  const storage = new InMemoryStorage();
  if (inCatalogue) {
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
  }
  for (const [index, { dateTime, load, volume }] of sessions.entries()) {
    await storage.saveSession(
      createSession({
        id: `s${index}` as SessionId,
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
                    volume: createVolume(volume),
                    load: createLoad(load),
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
  useStorageAccess.getState().configure(storage);
  render(
    <MemoryRouter
      initialEntries={[
        { pathname: `/exercises/${exerciseId}/progression`, state },
      ]}
    >
      <ScreenTitleProvider>
        <HeaderNav />
        <Routes>
          <Route
            path="/exercises/:exerciseId/progression"
            element={<ProgressionScreen />}
          />
        </Routes>
      </ScreenTitleProvider>
    </MemoryRouter>,
  );
  return storage;
}

describe('ProgressionScreen (spec 004 FR-013..023, spec 017)', () => {
  it('shows the records, the facts, the chart and one row per session', async () => {
    await openDetail([
      { dateTime: daysAgo(60), load: kg(100), volume: reps(3) },
      { dateTime: daysAgo(3), load: kg(90), volume: reps(8) },
    ]);

    expect(
      await screen.findByRole('heading', { name: 'Squat' }),
    ).toBeInTheDocument();
    const records = await screen.findByRole('region', { name: 'Records' });
    expect(within(records).getByText('Heaviest weight')).toBeInTheDocument();
    expect(within(records).getByText('100 kg')).toBeInTheDocument();
    expect(within(records).getByText('Estimated 1RM')).toBeInTheDocument();
    expect(within(records).getByText('114 kg')).toBeInTheDocument();
    expect(
      within(records).getByText('from 90 kg × 8 reps'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('You’ve lifted 720 kg in Squat in the last 30 days.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('You’ve done 11 reps of Squat so far.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Metric' })).toHaveValue(
      'e1rm',
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('leaves out the 30-day fact when nothing was lifted in it, and says so in the chart', async () => {
    await openDetail([
      { dateTime: daysAgo(400), load: kg(50), volume: reps(5) },
    ]);
    expect(await screen.findByText(/5 reps of Squat/)).toBeInTheDocument();
    expect(screen.queryByText(/last 30 days/)).not.toBeInTheDocument();

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Range' }),
      '3m',
    );
    expect(
      screen.getByText('No values to chart for this metric in this range.'),
    ).toBeInTheDocument();
  });

  it('explains a weight exercise without estimated 1RM', async () => {
    await openDetail([
      { dateTime: daysAgo(1), load: kg(20), volume: reps(20) },
    ]);
    expect(
      await screen.findByText(/estimated 1rm is not shown/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('option', { name: 'Estimated 1RM' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [-10, 'Least assistance', '−10 kg'],
    [5, 'Most added weight', '+5 kg'],
  ])('bodyweight %i kg reads "%s"', async (extra, label, figure) => {
    await openDetail([
      {
        dateTime: daysAgo(1),
        load: { kind: 'bodyweight', addedOrAssistedKg: extra },
        volume: reps(6),
      },
    ]);
    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.getByText(figure)).toBeInTheDocument();
    expect(screen.queryByText(/you’ve/i)).not.toBeInTheDocument();
  });

  it('falls back to an available metric when a reload takes the chosen one away', async () => {
    const storage = await openDetail([
      { dateTime: daysAgo(1), load: kg(90), volume: reps(8) },
    ]);
    const metric = await screen.findByRole('combobox', { name: 'Metric' });
    await userEvent.selectOptions(metric, 'topLoad');

    const [session] = await storage.listSessions(FULL_RANGE);
    await storage.saveSession({
      ...session!,
      blocks: session!.blocks.map((block) => ({
        ...block,
        exercises: block.exercises.map((entry) => ({
          ...entry,
          sets: entry.sets.map((set) => ({ ...set, load: { kind: 'none' } })),
        })),
      })),
    });
    act(() =>
      useStorageStatusStore.setState((state) => ({
        timesReconnected: state.timesReconnected + 1,
      })),
    );

    expect(
      await screen.findByText('Most reps in a session'),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Metric' })).toHaveValue(
      'bestReps',
    );
    expect(screen.queryByText(/no values to chart/i)).not.toBeInTheDocument();
  });

  it('measures a free-text exercise in reps', async () => {
    await openDetail([
      {
        dateTime: daysAgo(1),
        load: { kind: 'freeText', text: 'red band' },
        volume: reps(15),
      },
    ]);
    const records = await screen.findByRole('region', { name: 'Records' });
    expect(within(records).getByText('Most reps in a set')).toBeInTheDocument();
    expect(
      within(records).getByText('Most reps in a session'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/estimated 1rm/i)).not.toBeInTheDocument();
  });

  it.each([
    ['never logged', [], true, /isn’t available yet/],
    [
      'a plank',
      [
        {
          dateTime: daysAgo(1),
          load: { kind: 'none' } as Load,
          volume: { kind: 'duration', seconds: 60 } as Volume,
        },
      ],
      true,
      /isn’t available for this exercise/,
    ],
    ['deleted', [], false, /no longer in your catalogue/],
  ])(
    'says the detail is unavailable: %s',
    async (_name, sessions, inCatalogue, message) => {
      await openDetail(sessions, { inCatalogue });
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
    },
  );

  const sessionsEvery = (count: number, days: number) =>
    Array.from({ length: count }, (_, i) => ({
      dateTime: daysAgo(i * days),
      load: kg(100),
      volume: reps(5),
    }));
  const grouping = /each point is the best session of its/;

  it('completes a long session list in steps (spec 022 FR-001)', async () => {
    await openDetail(sessionsEvery(100, 1));
    await screen.findByRole('heading', { name: 'Squat' });

    expect(screen.getAllByRole('listitem').length).toBeLessThan(100);
    await waitFor(() =>
      expect(screen.getAllByRole('listitem')).toHaveLength(100),
    );
  });

  it('says when older chart points are grouped, and still counts every session aloud (spec 022 FR-002)', async () => {
    await openDetail(sessionsEvery(80, 5));

    expect(await screen.findByText(grouping)).toHaveTextContent(
      'Older than 3 months: each point is the best session of its month.',
    );
    expect(screen.getByText(/^80 sessions\./)).toBeInTheDocument();
    // Three months or less fit: every session has its point again.
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Range' }),
      '3m',
    );
    expect(screen.queryByText(grouping)).not.toBeInTheDocument();
  });

  it('goes back to where it was opened from, or to Insights', async () => {
    await openDetail([]);
    expect(await screen.findByRole('link', { name: 'Back' })).toHaveAttribute(
      'href',
      '/insights',
    );
  });

  it('goes back to Exercises when opened there', async () => {
    await openDetail([], { state: { from: '/exercises' } });
    expect(await screen.findByRole('link', { name: 'Back' })).toHaveAttribute(
      'href',
      '/exercises',
    );
  });
});
