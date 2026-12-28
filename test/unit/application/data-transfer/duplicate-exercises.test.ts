import { describe, expect, it } from 'vitest';
import { findDuplicateExercises } from '@/application/data-transfer/duplicate-exercises';
import { buildExportFile } from '@/application/data-transfer/export-file';
import type { LoggingDraft } from '@/application/ports/logging-draft';
import { createSession } from '@/domain/session';
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId, SessionId } from '@/domain/ids';

const exercise = (id: string, canonicalName: string): Exercise => ({
  id: id as ExerciseId,
  canonicalName,
  aliases: [],
  defaultLoadType: 'weight',
  defaultVolumeKind: 'reps',
  trackEffort: false,
  unilateral: false,
  discipline: 'Strength',
});

const sessionWith = (exerciseId: string) =>
  createSession({
    id: `with-${exerciseId}` as SessionId,
    dateTime: '2026-09-10T18:00:00.000Z',
    notes: '',
    blocks: [
      {
        type: 'straightSets',
        exercises: [
          { exerciseId: exerciseId as ExerciseId, notes: '', sets: [] },
        ],
      },
    ],
  });

const draftWith = (exerciseId: string): LoggingDraft => ({
  id: 'draft',
  dateTime: '2026-09-11T09:00:00.000Z',
  lastEditedAt: '2026-09-11T09:00:00.000Z',
  notes: '',
  blocks: [
    {
      id: 'b',
      type: 'straightSets',
      exercises: [
        { id: 'e', exerciseId: exerciseId as ExerciseId, notes: '', sets: [] },
      ],
    },
  ],
});

const source = (exercises: Exercise[], used: string[] = []) => ({
  exercises,
  sessions: used.map(sessionWith),
  settings: undefined,
  loggingDraft: undefined,
});

const find = (
  local: ReturnType<typeof source>,
  file: ReturnType<typeof source>,
) => findDuplicateExercises(local, buildExportFile(file));

describe('findDuplicateExercises (spec 021 FR-005)', () => {
  it('matches names ignoring case, accents and spaces around them', () => {
    const { unused } = find(
      source([exercise('here', ' Flexión '), exercise('other', 'Plank')]),
      source([exercise('file', 'flexion')]),
    );
    expect(unused).toEqual([{ name: 'flexion', from: 'here', into: 'file' }]);
  });

  it('leaves alone what the file replaces by id, and names left blank', () => {
    const { unused, used } = find(
      source([exercise('same', 'Squat'), exercise('blank', '')]),
      source([
        exercise('same', 'Squat'),
        exercise('twin', 'Squat'),
        exercise('blank-too', ' '),
      ]),
    );
    expect([...unused, ...used]).toEqual([]);
  });

  it('keeps the one with a history when the file has the name twice', () => {
    const { used } = find(
      source([exercise('here', 'Squat')], ['here']),
      source([exercise('empty', 'Squat'), exercise('full', 'Squat')], ['full']),
    );
    expect(used).toEqual([{ name: 'Squat', from: 'here', into: 'full' }]);
  });

  it('counts a form not stored yet as a use', () => {
    const file = buildExportFile(source([exercise('file', 'Squat')]));
    const { unused, used } = findDuplicateExercises(
      source([exercise('here', 'Squat')]),
      file,
      { openDrafts: [draftWith('here')], hasUnreadableFiles: false },
    );
    expect(unused).toEqual([]);
    expect(used).toHaveLength(1);
  });

  it('replaces nothing while a file that may name it can not be read', () => {
    const file = buildExportFile(source([exercise('file', 'Squat')]));
    expect(
      findDuplicateExercises(source([exercise('here', 'Squat')]), file, {
        openDrafts: [],
        hasUnreadableFiles: true,
      }),
    ).toEqual({ unused: [], used: [], keptTwice: 1 });
  });
});
