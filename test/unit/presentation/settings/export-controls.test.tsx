import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExportControls } from '@/presentation/settings/export-controls';
import { useStorageAccess } from '@/application/storage-access';
import { useFileExchangeAccess } from '@/application/file-exchange-access';
import { EXPORT_FORMAT } from '@/application/data-transfer/export-file';
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId, SessionId } from '@/domain/ids';
import { FULL_RANGE } from '@/application/date-range';
import { createSession } from '@/domain/session';
import { createSet } from '@/domain/set';
import { createLoad } from '@/domain/load';
import { createVolume } from '@/domain/volume';
import { useStorageStatusStore } from '@/application/storage-status-store';
import {
  fileSystemStatus,
  InMemoryStorage,
  InMemoryFileExchange,
} from '../../../support';

describe('ExportControls (spec 006 FR-007/009)', () => {
  let storage: InMemoryStorage;
  let fileExchange: InMemoryFileExchange;

  beforeEach(async () => {
    storage = new InMemoryStorage();
    fileExchange = new InMemoryFileExchange();
    useStorageAccess.getState().configure(storage);
    useFileExchangeAccess.getState().configure(fileExchange);
    await storage.saveExercise({
      id: 'ex-1' as ExerciseId,
      canonicalName: 'Back squat',
      aliases: [],
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    } satisfies Exercise);
    await storage.saveSession(
      createSession({
        id: 'sess-1' as SessionId,
        dateTime: '2026-09-10T18:00:00.000Z',
        notes: '',
        blocks: [
          {
            type: 'straightSets',
            exercises: [
              {
                exerciseId: 'ex-1' as ExerciseId,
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
          },
        ],
      }),
    );
  });

  it('"Export data" saves a .json file with the interchange format, MIME type, and content', async () => {
    const user = userEvent.setup();
    render(<ExportControls />);

    await user.click(screen.getByRole('button', { name: 'Export data' }));

    await waitFor(() => expect(fileExchange.saved).toHaveLength(1));
    const [saved] = fileExchange.saved;
    expect(saved?.suggestedName).toMatch(/^gym-log-export-.*\.json$/);
    expect(saved?.mimeType).toBe('application/json');
    const parsed: unknown = JSON.parse(saved!.content);
    expect(parsed).toMatchObject({
      format: EXPORT_FORMAT,
      sessions: [{ id: 'sess-1' }],
      exerciseCatalogue: [{ id: 'ex-1', canonicalName: 'Back squat' }],
    });
  });

  it('"Export for spreadsheet" saves a .csv file with the MIME type and a row per session', async () => {
    const user = userEvent.setup();
    render(<ExportControls />);

    await user.click(
      screen.getByRole('button', { name: 'Export for spreadsheet' }),
    );

    await waitFor(() => expect(fileExchange.saved).toHaveLength(1));
    const [saved] = fileExchange.saved;
    expect(saved?.suggestedName).toMatch(/^gym-log-sessions-.*\.csv$/);
    expect(saved?.mimeType).toBe('text/csv');
    const lines = saved!.content.split('\n');
    expect(lines).toHaveLength(2); // header + the one logged Set
    expect(lines[1]).toContain('Back squat');
  });

  it('disables both buttons and shows "Exporting…" while a save is in flight, then re-enables them', async () => {
    let resolveSave: (() => void) | undefined;
    vi.spyOn(fileExchange, 'saveFile').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = () => resolve(undefined);
        }),
    );
    const user = userEvent.setup();
    render(<ExportControls />);

    await user.click(screen.getByRole('button', { name: 'Export data' }));

    const exportingButton = await screen.findByRole('button', {
      name: 'Exporting…',
    });
    expect(exportingButton).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Export for spreadsheet' }),
    ).toBeDisabled();

    resolveSave?.();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Export data' })).toBeEnabled(),
    );
    expect(
      screen.getByRole('button', { name: 'Export for spreadsheet' }),
    ).toBeEnabled();
  });

  it.each([
    ['Export data', /\.json$/],
    ['Export for spreadsheet', /\.csv$/],
  ])('"%s" says when it fails, and tries again', async (name, file) => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(fileExchange, 'saveFile').mockRejectedValueOnce(new Error('no'));
    render(<ExportControls />);

    await userEvent.click(screen.getByRole('button', { name }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The export wasn’t saved',
    );
    expect(screen.getByRole('button', { name })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fileExchange.saved).toHaveLength(1));
    expect(fileExchange.saved[0]?.suggestedName).toMatch(file);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('includes workouts dated in the future (spec 021 FR-001)', async () => {
    const [session] = await storage.listSessions(FULL_RANGE);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    await storage.saveSession({
      ...session!,
      id: 'tomorrow' as SessionId,
      dateTime: tomorrow,
    });
    render(<ExportControls />);
    await userEvent.click(screen.getByRole('button', { name: 'Export data' }));
    await waitFor(() => expect(fileExchange.saved).toHaveLength(1));
    expect(fileExchange.saved[0]?.content).toContain(tomorrow);
  });

  it('says which damaged files an export leaves out (spec 014 FR-007)', () => {
    useStorageStatusStore.setState({
      status: fileSystemStatus({ unreadableFiles: ['sessions/a.json'] }),
    });
    render(<ExportControls />);
    expect(screen.getByRole('note')).toHaveTextContent('sessions/a.json');
    useStorageStatusStore.setState({ status: undefined });
  });
});
