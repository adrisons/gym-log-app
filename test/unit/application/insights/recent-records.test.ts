import { describe, expect, it } from 'vitest';
import { buildRecentRecords } from '@/application/insights/recent-records';
import { createSession } from '@/domain/session';
import { createBlock } from '@/domain/block';
import { createSet } from '@/domain/set';
import { createLoad } from '@/domain/load';
import { createVolume } from '@/domain/volume';
import type { Exercise } from '@/domain/exercise';
import type { ExerciseId, SessionId } from '@/domain/ids';
import type { ExerciseEntry } from '@/domain/exercise-entry';
import type { Session } from '@/domain/session';

const NOW = new Date('2026-06-01T00:00:00.000Z');

function exercise(
  id: string,
  canonicalName: string,
  defaultLoadType: Exercise['defaultLoadType'] = 'weight',
): Exercise {
  return {
    id: id as ExerciseId,
    canonicalName,
    aliases: [],
    defaultLoadType,
    defaultVolumeKind: 'reps',
    trackEffort: false,
    unilateral: false,
    discipline: 'Strength',
  };
}

function weightSession(
  id: string,
  dateTime: string,
  exerciseId: ExerciseId,
  kg: number,
): Session {
  const entry: ExerciseEntry = {
    exerciseId,
    notes: '',
    sets: [
      createSet({
        volume: createVolume({ kind: 'reps', count: 5 }),
        load: createLoad({ kind: 'weight', value: kg, unit: 'kg' }),
        setKind: 'working',
        completed: true,
      }),
    ],
  };
  return createSession({
    id: id as SessionId,
    dateTime,
    notes: '',
    blocks: [createBlock({ type: 'straightSets', exercises: [entry] })],
  });
}

function freeTextSession(
  id: string,
  dateTime: string,
  exerciseId: ExerciseId,
  reps: number,
): Session {
  const entry: ExerciseEntry = {
    exerciseId,
    notes: '',
    sets: [
      createSet({
        volume: createVolume({ kind: 'reps', count: reps }),
        load: createLoad({ kind: 'freeText', text: 'red band' }),
        setKind: 'working',
        completed: true,
      }),
    ],
  };
  return createSession({
    id: id as SessionId,
    dateTime,
    notes: '',
    blocks: [createBlock({ type: 'straightSets', exercises: [entry] })],
  });
}

describe('buildRecentRecords', () => {
  it('produces an entry for a session within 30 days that ties/beats the all-time-best e1RM', () => {
    const squat = exercise('ex-squat', 'Squat');
    const sessions = [
      weightSession('s1', '2026-01-01T10:00:00.000Z', squat.id, 80),
      weightSession('s2', '2026-05-25T10:00:00.000Z', squat.id, 100),
    ];
    const entries = buildRecentRecords([{ exercise: squat, sessions }], NOW);
    const e1rmEntry = entries.find((e) => e.metric === 'e1rm');
    expect(e1rmEntry).toBeDefined();
    expect(e1rmEntry!.sessionId).toBe('s2');
  });

  it('produces no entry when the all-time-best was set more than 30 days ago with nothing since', () => {
    const squat = exercise('ex-squat', 'Squat');
    const sessions = [
      weightSession('s1', '2026-01-01T10:00:00.000Z', squat.id, 100),
      weightSession('s2', '2026-01-15T10:00:00.000Z', squat.id, 90),
    ];
    const entries = buildRecentRecords([{ exercise: squat, sessions }], NOW);
    expect(entries.find((e) => e.metric === 'e1rm')).toBeUndefined();
  });

  it('produces no entry when later sessions only tie the first one', () => {
    const squat = exercise('ex-squat', 'Squat');
    const sessions = [
      weightSession('s1', '2026-05-10T10:00:00.000Z', squat.id, 100),
      weightSession('s2', '2026-05-20T10:00:00.000Z', squat.id, 100),
    ];
    const entries = buildRecentRecords([{ exercise: squat, sessions }], NOW);
    expect(entries).toEqual([]);
  });

  it('produces no entry for an exercise logged once', () => {
    const squat = exercise('ex-squat', 'Squat');
    const sessions = [
      weightSession('s1', '2026-05-25T10:00:00.000Z', squat.id, 100),
    ];
    expect(buildRecentRecords([{ exercise: squat, sessions }], NOW)).toEqual(
      [],
    );
  });

  it('gives one entry per exercise, the newest 7 only', () => {
    const all = Array.from({ length: 9 }, (_, i) => {
      const item = exercise(`ex-${i}`, `Exercise ${i}`);
      return {
        exercise: item,
        sessions: [
          weightSession(`a${i}`, '2026-05-01T10:00:00.000Z', item.id, 80),
          weightSession(`b${i}`, `2026-05-1${i}T10:00:00.000Z`, item.id, 90),
        ],
      };
    });
    const entries = buildRecentRecords(all, NOW);
    expect(entries.map((e) => e.exerciseName)).toEqual(
      [8, 7, 6, 5, 4, 3, 2].map((i) => `Exercise ${i}`),
    );
    expect(entries[0]).toMatchObject({
      metric: 'e1rm',
      unit: 'kg',
      recordIndex: 1,
    });
    expect(entries[0]!.trend).toHaveLength(2);
  });

  it('never produces an e1rm entry for a FreeText-only exercise', () => {
    const freeTextEx = exercise('ex-freetext', 'Band Row', 'freeText');
    const sessions = [
      freeTextSession('s1', '2026-05-25T10:00:00.000Z', freeTextEx.id, 15),
    ];
    const entries = buildRecentRecords(
      [{ exercise: freeTextEx, sessions }],
      NOW,
    );
    expect(entries.find((e) => e.metric === 'e1rm')).toBeUndefined();
  });
});

describe('a record card trend', () => {
  it('keeps at most 10 points and always the record', () => {
    const squat = exercise('ex-squat', 'Squat');
    const sessions = Array.from({ length: 15 }, (_, i) =>
      weightSession(
        `s${i}`,
        `2026-05-${String(i + 10)}T10:00:00.000Z`,
        squat.id,
        i === 2 ? 100 : 50,
      ),
    );
    const [entry] = buildRecentRecords([{ exercise: squat, sessions }], NOW);
    expect(entry!.trend).toHaveLength(10);
    expect(entry!.recordIndex).toBe(0);
    expect(entry!.trend[0]).toBeGreaterThan(entry!.trend[1]!);
  });
});
