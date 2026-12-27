import { describe, expect, it } from 'vitest';
import {
  buildExerciseDetail,
  exerciseSessionRows,
  openingMetric,
} from '@/application/progression/exercise-detail';
import { buildProgressionSeries } from '@/application/progression/progression-series';
import type { ExerciseId, SessionId } from '@/domain/ids';
import type { Load } from '@/domain/load';
import type { Session } from '@/domain/session';
import type { Set } from '@/domain/set';
import type { Volume } from '@/domain/volume';

const EXERCISE = 'ex-1' as ExerciseId;
const NOW = new Date('2026-06-30T12:00:00.000Z');

const reps = (count: number): Volume => ({ kind: 'reps', count });
const kg = (value: number): Load => ({ kind: 'weight', value, unit: 'kg' });
const lb = (value: number): Load => ({ kind: 'weight', value, unit: 'lb' });
const body = (extra?: number): Load =>
  extra === undefined
    ? { kind: 'bodyweight' }
    : { kind: 'bodyweight', addedOrAssistedKg: extra };

function set(load: Load, volume: Volume, setKind: Set['setKind'] = 'working') {
  return { load, volume, setKind, completed: true };
}

function session(date: string, ...sets: Set[]): Session {
  return {
    id: date as SessionId,
    dateTime: `${date}T12:00:00.000Z`,
    notes: '',
    blocks: [
      {
        type: 'straightSets',
        exercises: [
          { exerciseId: EXERCISE, notes: '', sets },
          {
            exerciseId: 'other' as ExerciseId,
            notes: '',
            sets: [set(kg(500), reps(5))],
          },
        ],
      },
    ],
  };
}

function detailOf(...sessions: Session[]) {
  const detail = buildExerciseDetail(sessions, EXERCISE, NOW);
  if (detail.status !== 'available') throw new Error(detail.reason);
  return detail;
}

const summary = (detail: ReturnType<typeof detailOf>) =>
  detail.records.map((r) => [r.type, r.value, r.dateTime.slice(0, 10)]);

describe('buildExerciseDetail (spec 017)', () => {
  it('weight: heaviest weight and best estimated 1RM may be different sets', () => {
    const detail = detailOf(
      session('2026-06-01', set(kg(100), reps(3))),
      session('2026-06-08', set(kg(90), reps(8))),
    );
    expect(detail.kind).toBe('weight');
    expect(summary(detail)).toEqual([
      ['heaviestWeight', 100, '2026-06-01'],
      ['e1rm', 114, '2026-06-08'],
    ]);
    expect(detail.metrics).toEqual([
      'e1rm',
      'topLoad',
      'tonnage',
      'repsAtLoad',
    ]);
  });

  it('weight: no estimated 1RM without a set of 1-12 reps', () => {
    const detail = detailOf(session('2026-06-01', set(kg(40), reps(20))));
    expect(summary(detail)).toEqual([['heaviestWeight', 40, '2026-06-01']]);
    expect(detail.metrics).not.toContain('e1rm');
  });

  it('weight: a carry measured in time offers only the metrics it has', () => {
    const detail = detailOf(
      session('2026-06-01', set(kg(40), { kind: 'duration', seconds: 30 })),
    );
    expect(detail.metrics).toEqual(['topLoad']);
    expect(detail.facts).toEqual({ recentTonnage: 0, totalReps: 0 });
  });

  it('dates a repeated record to the first session, with its longest set', () => {
    expect(
      summary(
        detailOf(
          session('2026-06-15', set(kg(100), reps(15))),
          session('2026-06-01', set(kg(100), reps(13)), set(kg(100), reps(14))),
          session('2026-06-08', set(kg(100), reps(15))),
        ),
      ),
    ).toEqual([['heaviestWeight', 100, '2026-06-01']]);
  });

  it('ignores warm-ups', () => {
    const detail = detailOf(
      session(
        '2026-06-01',
        set(kg(200), reps(1), 'warmUp'),
        set(kg(100), reps(15), 'toFailure'),
      ),
    );
    expect(detail.records[0]!.value).toBe(100);
  });

  it('compares kg and lb as quantities, in the most recent unit', () => {
    const detail = detailOf(
      session('2026-06-01', set(lb(200), reps(15))),
      session('2026-06-08', set(kg(95), reps(15))),
    );
    expect(detail.unit).toBe('kg');
    expect(detail.records[0]!.value).toBe(95);
    expect(detail.facts!.recentTonnage).toBeCloseTo(
      95 * 15 + 200 * 0.45359237 * 15,
    );
  });

  it('facts: 30 days of tonnage, future excluded; reps of every working set', () => {
    const detail = detailOf(
      session('2026-05-30', set(kg(10), reps(10))),
      session('2026-05-31', set(kg(20), reps(10))),
      session('2026-06-20', set(kg(30), reps(10)), set(body(), reps(7))),
      session('2026-07-01', set(kg(40), reps(10))),
    );
    expect(detail.facts).toEqual({ recentTonnage: 500, totalReps: 47 });
  });

  it('bodyweight: added beats bodyweight alone, which beats assisted', () => {
    const assisted = session('2026-06-01', set(body(-20), reps(10)));
    const less = session('2026-06-08', set(body(-10), reps(8)));
    const alone = session('2026-06-15', set(body(), reps(3)));
    const added = session('2026-06-22', set(body(5), reps(2)));
    const best = (...s: Session[]) => detailOf(...s).records[0]!.value;
    expect(best(assisted, less)).toBe(-10);
    expect(best(assisted, less, alone)).toBe(0);
    expect(best(assisted, less, alone, added)).toBe(5);

    const detail = detailOf(assisted, less, alone, added);
    expect(detail.metrics).toEqual(['bodyweightLoad', 'bestReps']);
    expect(detail.facts).toBeUndefined();
    expect(summary(detail)[1]).toEqual(['bestReps', 10, '2026-06-01']);
  });

  it('reps: plain bodyweight, free text and a weight of 0 count reps', () => {
    for (const load of [
      body(),
      { kind: 'freeText', text: 'red band' } as const,
      kg(0),
    ]) {
      const detail = detailOf(
        session('2026-06-01', set(load, reps(12)), set(load, reps(15))),
        session('2026-06-08', set(load, reps(14))),
      );
      expect(detail.kind).toBe('reps');
      expect(summary(detail)).toEqual([
        ['bestReps', 15, '2026-06-01'],
        ['totalReps', 27, '2026-06-01'],
      ]);
    }
  });

  it('the most recent measurable session decides the kind', () => {
    const weight = session('2026-06-01', set(kg(60), reps(5)));
    const plank = session(
      '2026-06-20',
      set({ kind: 'none' }, { kind: 'duration', seconds: 60 }),
    );
    expect(detailOf(weight, plank).kind).toBe('weight');
    expect(
      detailOf(weight, session('2026-06-08', set(body(), reps(9)))).kind,
    ).toBe('reps');
  });

  it('ignores sets without volume, which are not working sets', () => {
    const loadOnly: Set = {
      load: kg(200),
      setKind: 'working',
      completed: true,
    };
    expect(
      buildExerciseDetail([session('2026-06-08', loadOnly)], EXERCISE, NOW),
    ).toEqual({ status: 'unavailable', reason: 'noWorkingSets' });
    const detail = detailOf(
      session('2026-06-01', set(body(), reps(9))),
      session('2026-06-08', loadOnly),
    );
    expect(detail.kind).toBe('reps');
  });

  it('keeps assisted sets out of the records of a reps exercise', () => {
    const detail = detailOf(
      session('2026-06-01', set(body(-20), reps(30)), set(body(), reps(20))),
      session('2026-06-08', set({ kind: 'none' }, reps(5))),
    );
    expect(detail.kind).toBe('reps');
    expect(summary(detail)).toEqual([
      ['bestReps', 5, '2026-06-08'],
      ['totalReps', 5, '2026-06-08'],
    ]);
  });

  it('opens on the metric a link asks for, or its version for this kind', () => {
    const weight = ['e1rm', 'topLoad', 'tonnage'] as const;
    expect(openingMetric('tonnage', [...weight])).toBe('tonnage');
    expect(openingMetric('tonnage', ['bestReps', 'totalReps'])).toBe(
      'totalReps',
    );
    expect(openingMetric('topLoad', ['bodyweightLoad', 'bestReps'])).toBe(
      'bodyweightLoad',
    );
    expect(openingMetric(undefined, [...weight])).toBe('e1rm');
    expect(openingMetric('e1rm', ['bestReps'])).toBe('bestReps');
  });

  it('is unavailable without working sets, or when nothing is measurable', () => {
    expect(buildExerciseDetail([], EXERCISE, NOW)).toEqual({
      status: 'unavailable',
      reason: 'noWorkingSets',
    });
    expect(
      buildExerciseDetail(
        [session('2026-06-01', set(kg(20), reps(10), 'warmUp'))],
        EXERCISE,
        NOW,
      ),
    ).toEqual({ status: 'unavailable', reason: 'noWorkingSets' });
    expect(
      buildExerciseDetail(
        [session('2026-06-01', set(body(), { kind: 'duration', seconds: 60 }))],
        EXERCISE,
        NOW,
      ),
    ).toEqual({ status: 'unavailable', reason: 'notMeasurable' });
  });

  it('every record is the highest point of its chart metric (SC-002)', () => {
    const metricOf = {
      heaviestWeight: 'topLoad',
      e1rm: 'e1rm',
      bodyweightLoad: 'bodyweightLoad',
      bestReps: 'bestReps',
      totalReps: 'totalReps',
    } as const;
    for (const loads of [
      [kg(100), lb(230), kg(90)],
      [body(-20), body(), body(-5)],
      [body(), body(), body()],
    ]) {
      const detail = detailOf(
        ...loads.map((load, i) =>
          session(
            `2026-06-0${i + 1}`,
            set(load, reps(8 - i)),
            set(load, reps(5)),
          ),
        ),
      );
      for (const record of detail.records) {
        const { chartPoints } = buildProgressionSeries(
          detail.sessions,
          EXERCISE,
          metricOf[record.type],
          'all',
        );
        expect(Math.max(...chartPoints.map((p) => p.value!))).toBe(
          record.value,
        );
      }
    }
  });

  it('lists sets as entered, with the best bodyweight set first', () => {
    const sessions = [
      session('2026-05-25', set(body(-20), reps(9))),
      session('2026-06-01', set(body(-20), reps(8)), set(body(), reps(3))),
      session('2026-06-08', set({ kind: 'none' }, reps(4))),
    ];
    const detail = detailOf(sessions[0]!, sessions[1]!);
    const series = buildProgressionSeries(
      detail.sessions,
      EXERCISE,
      'bodyweightLoad',
      'all',
    );
    const rows = exerciseSessionRows(sessions, EXERCISE, 'bodyweight', series);
    expect(rows.map((r) => [r.bestSet?.load, r.isPersonalRecord])).toEqual([
      [{ kind: 'none' }, false],
      [{ kind: 'bodyweight' }, true],
      [{ kind: 'bodyweight', addedOrAssistedKg: -20 }, false],
    ]);
  });
});
