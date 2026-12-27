/**
 * What an exercise's detail shows (spec 017; `docs/requirements.md` §5.8):
 * which kind of exercise it is, its records and its accumulated-work facts.
 * A pure function of the stored sessions; nothing here is persisted.
 */
import type { ExerciseId } from '@/domain/ids';
import type { Session } from '@/domain/session';
import type { Set } from '@/domain/set';
import { bodyweightLoadValue } from './bodyweight-load';
import { estimatedOneRepMax, isE1rmEligible } from './e1rm';
import { mostRecentNumericLoad } from './most-recent-load';
import { buildProgressionSeries } from './progression-series';
import type {
  ProgressionListRow,
  ProgressionMetric,
  ProgressionSeries,
} from './progression-series';
import type { NumericLoad } from './most-recent-load';
import { sessionTonnage } from './tonnage';
import { inUnit } from './weight-unit';
import type { WeightUnit } from './weight-unit';

export type ExerciseKind = 'weight' | 'bodyweight' | 'reps';

export interface ExerciseRecord {
  type: 'heaviestWeight' | 'e1rm' | 'bodyweightLoad' | 'bestReps' | 'totalReps';
  value: number;
  /** The set behind the record; absent for a whole-session record. */
  set?: Set;
  /** When it was first reached. */
  dateTime: string;
}

export interface ExerciseFacts {
  recentTonnage: number;
  totalReps: number;
}

export type ExerciseDetail =
  | { status: 'unavailable'; reason: 'noWorkingSets' | 'notMeasurable' }
  | {
      status: 'available';
      kind: ExerciseKind;
      /** The unit of every weight below. */
      unit: WeightUnit;
      metrics: ProgressionMetric[];
      records: ExerciseRecord[];
      /** Weight exercises only. */
      facts: ExerciseFacts | undefined;
      /** The sessions reduced to this exercise's sets of `kind`, with every
       * weight in `unit`: what the chart is drawn from. */
      sessions: Session[];
      fixedLoad: NumericLoad | undefined;
    };

const RECENT_DAYS = 30;
const ROUND_OFF = 1e-6;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

const KIND_METRICS: Record<ExerciseKind, ProgressionMetric[]> = {
  weight: ['e1rm', 'topLoad', 'tonnage', 'repsAtLoad'],
  bodyweight: ['bodyweightLoad', 'bestReps'],
  reps: ['bestReps', 'totalReps'],
};

function time(session: Session): number {
  return new Date(session.dateTime).getTime();
}

function workingSets(session: Session, exerciseId: ExerciseId): Set[] {
  return session.blocks
    .flatMap((block) => block.exercises)
    .filter((entry) => entry.exerciseId === exerciseId)
    .flatMap((entry) => entry.sets)
    .filter((set) => set.setKind !== 'warmUp');
}

function repsOf(set: Set): number {
  return set.volume?.kind === 'reps' ? set.volume.count : 0;
}

function isOfKind(set: Set, kind: ExerciseKind): boolean {
  switch (kind) {
    case 'weight':
      return set.load.kind === 'weight' && set.load.value > 0;
    case 'bodyweight':
      return set.load.kind === 'bodyweight';
    case 'reps':
      return !isOfKind(set, 'weight') && repsOf(set) > 0;
  }
}

/** FR-003: decided by the most recent session with a measurable set. */
function kindOf(newestFirst: Set[][]): ExerciseKind | undefined {
  const tracksAddedLoad = newestFirst.some((sets) =>
    sets.some(
      (set) =>
        set.load.kind === 'bodyweight' &&
        set.load.addedOrAssistedKg !== undefined,
    ),
  );
  const candidates: ExerciseKind[] = tracksAddedLoad
    ? ['weight', 'bodyweight', 'reps']
    : ['weight', 'reps'];
  for (const sets of newestFirst) {
    const kind = candidates.find((k) => sets.some((set) => isOfKind(set, k)));
    if (kind) return kind;
  }
  return undefined;
}

/**
 * The set behind a record, dated like the chart's (spec 015 FR-001): the first
 * session to reach the best value, equal estimates differing in the last
 * decimals. Within that session, more reps break a tie.
 */
function bestSet(
  type: ExerciseRecord['type'],
  oldestFirst: { dateTime: string; sets: Set[] }[],
  valueOf: (set: Set) => number | undefined,
): ExerciseRecord[] {
  let best: (ExerciseRecord & { set: Set }) | undefined;
  for (const { dateTime, sets } of oldestFirst) {
    for (const set of sets) {
      const value = valueOf(set);
      if (value === undefined) continue;
      if (
        !best ||
        value - best.value > ROUND_OFF ||
        (dateTime === best.dateTime &&
          Math.abs(value - best.value) <= ROUND_OFF &&
          repsOf(set) > repsOf(best.set))
      ) {
        best = { type, value, set, dateTime };
      }
    }
  }
  return best ? [best] : [];
}

const repsValue = (set: Set) => repsOf(set) || undefined;

function recordsOf(
  kind: ExerciseKind,
  oldestFirst: { dateTime: string; sets: Set[] }[],
): ExerciseRecord[] {
  switch (kind) {
    case 'weight':
      return [
        ...bestSet('heaviestWeight', oldestFirst, (set) =>
          set.load.kind === 'weight' ? set.load.value : undefined,
        ),
        ...bestSet('e1rm', oldestFirst, (set) =>
          isE1rmEligible(set) ? estimatedOneRepMax(set) : undefined,
        ),
      ];
    case 'bodyweight':
      return [
        ...bestSet('bodyweightLoad', oldestFirst, (set) =>
          bodyweightLoadValue(set.load),
        ),
        ...bestSet('bestReps', oldestFirst, repsValue),
      ];
    case 'reps': {
      const totals = oldestFirst.map(({ dateTime, sets }) => ({
        dateTime,
        value: sets.reduce((sum, set) => sum + repsOf(set), 0),
      }));
      const mostInASession = totals.reduce((best, total) =>
        total.value > best.value ? total : best,
      );
      return [
        ...bestSet('bestReps', oldestFirst, repsValue),
        { type: 'totalReps', ...mostInASession },
      ];
    }
  }
}

export function buildExerciseDetail(
  allSessions: Session[],
  exerciseId: ExerciseId,
  asOf: Date = new Date(),
): ExerciseDetail {
  const newestFirst = [...allSessions]
    .sort((a, b) => time(b) - time(a))
    .map((session) => ({ session, sets: workingSets(session, exerciseId) }))
    .filter(({ sets }) => sets.length > 0);
  if (newestFirst.length === 0) {
    return { status: 'unavailable', reason: 'noWorkingSets' };
  }

  const kind = kindOf(newestFirst.map(({ sets }) => sets));
  if (!kind) return { status: 'unavailable', reason: 'notMeasurable' };

  const measured = newestFirst
    .map(({ session, sets }) => ({
      session,
      sets: sets.filter((set) => isOfKind(set, kind)),
    }))
    .filter(({ sets }) => sets.length > 0);
  const newestLoad = measured[0]!.sets[0]!.load;
  const unit = newestLoad.kind === 'weight' ? newestLoad.unit : 'kg';

  const reduced = measured.map(({ session, sets }) => ({
    session,
    dateTime: session.dateTime,
    sets: sets.map((set) => inUnit(set, unit)),
  }));
  const sessions = reduced.map(({ session, sets }): Session => ({
    ...session,
    blocks: [
      { type: 'straightSets', exercises: [{ exerciseId, notes: '', sets }] },
    ],
  }));
  const fixedLoad = mostRecentNumericLoad(sessions, exerciseId);

  const now = asOf.getTime();
  const recentSets = reduced
    .filter(({ session }) => {
      const age = now - time(session);
      return age >= 0 && age <= RECENT_DAYS * MILLISECONDS_PER_DAY;
    })
    .flatMap(({ sets }) => sets);

  return {
    status: 'available',
    kind,
    unit,
    metrics: KIND_METRICS[kind].filter((metric) =>
      buildProgressionSeries(
        sessions,
        exerciseId,
        metric,
        'all',
        fixedLoad,
      ).chartPoints.some(
        ({ value }) =>
          value !== undefined && (metric === 'bodyweightLoad' || value > 0),
      ),
    ),
    records: recordsOf(kind, [...reduced].reverse()),
    facts:
      kind === 'weight'
        ? {
            recentTonnage: sessionTonnage(recentSets).value,
            totalReps: newestFirst
              .flatMap(({ sets }) => sets)
              .reduce((sum, set) => sum + repsOf(set), 0),
          }
        : undefined,
    sessions,
    fixedLoad,
  };
}

/**
 * The metric to open on: the one asked for (Insights links to a record's
 * metric), or this kind's version of it, or the first available.
 */
export function openingMetric(
  asked: ProgressionMetric | undefined,
  metrics: ProgressionMetric[],
): ProgressionMetric {
  const equivalent: Partial<Record<ProgressionMetric, ProgressionMetric>> = {
    topLoad: 'bodyweightLoad',
    tonnage: 'totalReps',
  };
  return (
    [asked, asked && equivalent[asked]].find(
      (metric) => metric !== undefined && metrics.includes(metric),
    ) ?? metrics[0]!
  );
}

/**
 * The session list (FR-8): every session with its sets as entered, marked
 * with the records of the charted `series`. For a bodyweight exercise the best
 * set is the one with the best load, as in its records.
 */
export function exerciseSessionRows(
  allSessions: Session[],
  exerciseId: ExerciseId,
  kind: ExerciseKind,
  series: ProgressionSeries,
): ProgressionListRow[] {
  const recordIds = series.listRows
    .filter((row) => row.isPersonalRecord)
    .map((row) => row.sessionId);
  const bestBySession = new Map(
    allSessions.map((session) => [
      session.id,
      bestSet(
        'bodyweightLoad',
        [
          {
            dateTime: session.dateTime,
            sets: workingSets(session, exerciseId),
          },
        ],
        (set) => bodyweightLoadValue(set.load),
      )[0]?.set,
    ]),
  );
  return buildProgressionSeries(
    allSessions,
    exerciseId,
    'topLoad',
    'all',
  ).listRows.map((row) => ({
    ...row,
    bestSet:
      (kind === 'bodyweight' ? bestBySession.get(row.sessionId) : undefined) ??
      row.bestSet,
    isPersonalRecord: recordIds.includes(row.sessionId),
  }));
}
