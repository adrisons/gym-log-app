/**
 * The progression screen's orchestrator (spec 004 FR-014/016/017/018/019/
 *020/021/022; data-model.md "Derived: Progression series"). A pure
 * function of its inputs — no hidden state, no `StoragePort` access.
 */
import type { Session } from '@/domain/session';
import type { Set } from '@/domain/set';
import type { ExerciseId, SessionId } from '@/domain/ids';
import { estimatedOneRepMax, isE1rmEligible } from './e1rm';
import { sessionTonnage } from './tonnage';
import { bestWorkingSet } from './best-working-set';
import type { NumericLoad } from './most-recent-load';

export type ProgressionMetric = 'e1rm' | 'topLoad' | 'tonnage' | 'repsAtLoad';
export type ProgressionRange = '3m' | '6m' | '12m' | 'all';

/**
 * FR-021's one-sentence explanation. Exported so `presentation/` can show
 * it whenever e1RM is unavailable for an exercise, independent of which
 * metric happens to be currently selected — the screen defaults away from
 * 'e1rm' to an available metric (FR-021's "offer the metrics that do
 * apply"), so `ProgressionSeries.metricUnavailableReason` (only populated
 * when `metric === 'e1rm'`) alone would never surface it in that case.
 */
export const E1RM_UNAVAILABLE_REASON =
  'Estimated 1RM is not shown because this exercise has no logged set with a numeric Weight or added-Bodyweight load of 1-12 reps.';

export interface ProgressionListRow {
  sessionId: SessionId;
  dateTime: string;
  bestSet: Set | undefined;
  setCount: number;
  isPersonalRecord: boolean;
}

export interface ProgressionChartPoint {
  sessionId: SessionId;
  dateTime: string;
  value: number | undefined;
  isPersonalRecord: boolean;
}

export interface ProgressionSeries {
  metric: ProgressionMetric;
  metricAvailable: boolean;
  metricUnavailableReason: string | undefined;
  availableMetrics: ProgressionMetric[];
  /** The unit of every chart point's value: the latest weight unit entered,
   * or reps. */
  unit: WeightUnit | 'reps';
  listRows: ProgressionListRow[];
  chartPoints: ProgressionChartPoint[];
}

function isWorkingSet(set: Set): boolean {
  return set.setKind === 'working' || set.setKind === 'toFailure';
}

function workingSetsForExercise(
  session: Session,
  exerciseId: ExerciseId,
): Set[] {
  const sets: Set[] = [];
  for (const block of session.blocks) {
    for (const entry of block.exercises) {
      if (entry.exerciseId === exerciseId) {
        sets.push(...entry.sets.filter(isWorkingSet));
      }
    }
  }
  return sets;
}

const KG_PER_LB = 0.45359237;

function convert(value: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return value;
  return value * (to === 'kg' ? KG_PER_LB : 1 / KG_PER_LB);
}

export type WeightUnit = 'kg' | 'lb';

function enteredUnit(set: Set): WeightUnit | undefined {
  if (set.load.kind === 'weight') return set.load.unit;
  if (numericLoadValue(set) !== undefined) return 'kg';
  return undefined;
}

/** `set` with its load in `unit`, so that values compare by weight. */
function inUnit(set: Set, unit: WeightUnit): Set {
  const from = enteredUnit(set);
  if (from === undefined || from === unit) return set;
  const { load } = set;
  if (load.kind === 'weight') {
    return {
      ...set,
      load: { ...load, value: convert(load.value, from, unit), unit },
    };
  }
  if (load.kind === 'bodyweight' && load.addedOrAssistedKg !== undefined) {
    // The field is named for kg; here it only feeds computations.
    return {
      ...set,
      load: {
        ...load,
        addedOrAssistedKg: convert(load.addedOrAssistedKg, from, unit),
      },
    };
  }
  return set;
}

function numericLoadValue(set: Set): number | undefined {
  if (set.load.kind === 'weight') return set.load.value;
  if (
    set.load.kind === 'bodyweight' &&
    set.load.addedOrAssistedKg !== undefined
  ) {
    return set.load.addedOrAssistedKg;
  }
  return undefined;
}

function repsOf(set: Set): number {
  return set.volume?.kind === 'reps' ? set.volume.count : 0;
}

function hasReps(sets: Set[]): boolean {
  return sets.some((set) => set.volume?.kind === 'reps');
}

/**
 * The personal record (spec 015 FR-001): the first session, in date order,
 * to reach the all-time best, provided an earlier one had a lower value.
 * `newestFirst` is in reverse date order.
 */
function recordSessionId(
  newestFirst: { sessionId: SessionId; value: number | undefined }[],
): SessionId | undefined {
  let best: number | undefined;
  let record: SessionId | undefined;
  for (let i = newestFirst.length - 1; i >= 0; i--) {
    const { sessionId, value } = newestFirst[i]!;
    if (value === undefined) continue;
    if (best === undefined) best = value;
    else if (value > best) {
      best = value;
      record = sessionId;
    }
  }
  return record;
}

function metricValue(
  workingSets: Set[],
  metric: ProgressionMetric,
  fixedLoadValue: number | undefined,
  weighted: boolean,
): number | undefined {
  // Nothing performed is no value, not a zero (spec 015 FR-002).
  if (workingSets.length === 0) return undefined;
  switch (metric) {
    case 'e1rm': {
      const eligible = workingSets.filter(isE1rmEligible);
      if (eligible.length === 0) return undefined;
      return Math.max(...eligible.map(estimatedOneRepMax));
    }
    case 'topLoad': {
      const values = workingSets
        .map(numericLoadValue)
        .filter((v): v is number => v !== undefined);
      if (values.length === 0) return undefined;
      return Math.max(...values);
    }
    case 'tonnage':
      // Reps stand in for tonnage only when no session has a load.
      if (!hasReps(workingSets)) return undefined;
      if (weighted && !workingSets.some(enteredUnit)) return undefined;
      return sessionTonnage(workingSets).value;
    case 'repsAtLoad': {
      if (fixedLoadValue === undefined) return undefined;
      const matching = workingSets.filter(
        (set) => numericLoadValue(set) === fixedLoadValue,
      );
      if (!hasReps(matching)) return undefined;
      return matching.reduce((sum, set) => sum + repsOf(set), 0);
    }
  }
}

function bestOf(entered: Set[], comparable: Set[]): Set | undefined {
  const best = bestWorkingSet(comparable);
  return best && entered[comparable.indexOf(best)];
}

function hasAnyE1rmEligibleSet(
  exerciseSessions: Session[],
  exerciseId: ExerciseId,
): boolean {
  return exerciseSessions.some((session) =>
    workingSetsForExercise(session, exerciseId).some(isE1rmEligible),
  );
}

function rangeStartMillis(range: ProgressionRange): number {
  if (range === 'all') return -Infinity;
  const months = range === '3m' ? 3 : range === '6m' ? 6 : 12;
  const from = new Date();
  from.setMonth(from.getMonth() - months);
  return from.getTime();
}

export function buildProgressionSeries(
  exerciseSessions: Session[],
  exerciseId: ExerciseId,
  metric: ProgressionMetric,
  range: ProgressionRange,
  fixedLoad?: NumericLoad,
): ProgressionSeries {
  const sorted = [...exerciseSessions].sort(
    (a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime(),
  );

  const e1rmAvailable = hasAnyE1rmEligibleSet(sorted, exerciseId);
  const availableMetrics: ProgressionMetric[] = [
    ...(e1rmAvailable ? (['e1rm'] as const) : []),
    'topLoad',
    'tonnage',
    'repsAtLoad',
  ];

  const metricAvailable = metric !== 'e1rm' || e1rmAvailable;
  const metricUnavailableReason =
    metric === 'e1rm' && !e1rmAvailable ? E1RM_UNAVAILABLE_REASON : undefined;

  // `sorted` is newest first.
  const unit = sorted
    .flatMap((session) => workingSetsForExercise(session, exerciseId))
    .map(enteredUnit)
    .find((entered) => entered !== undefined);
  const fixedLoadValue =
    fixedLoad &&
    convert(fixedLoad.value, fixedLoad.unit, unit ?? fixedLoad.unit);
  const comparableSets = (session: Session): Set[] =>
    workingSetsForExercise(session, exerciseId).map((set) =>
      unit === undefined ? set : inUnit(set, unit),
    );
  const valueOf = (session: Session): number | undefined =>
    metricValue(
      comparableSets(session),
      metric,
      fixedLoadValue,
      unit !== undefined,
    );

  const allTimeValues = sorted.map((session) => ({
    sessionId: session.id,
    value: valueOf(session),
  }));
  const recordId = recordSessionId(allTimeValues);

  const listRows: ProgressionListRow[] = sorted.map((session) => {
    const sets = workingSetsForExercise(session, exerciseId);
    return {
      sessionId: session.id,
      dateTime: session.dateTime,
      // Chosen by weight, shown as entered.
      bestSet: bestOf(sets, comparableSets(session)),
      setCount: sets.length,
      isPersonalRecord: session.id === recordId,
    };
  });

  const rangeStart = rangeStartMillis(range);
  const chartPoints: ProgressionChartPoint[] = sorted
    .filter((session) => new Date(session.dateTime).getTime() >= rangeStart)
    .map((session) => ({
      sessionId: session.id,
      dateTime: session.dateTime,
      value: valueOf(session),
      isPersonalRecord: session.id === recordId,
    }));

  return {
    metric,
    metricAvailable,
    metricUnavailableReason,
    availableMetrics,
    unit: metric === 'repsAtLoad' ? 'reps' : (unit ?? 'reps'),
    listRows,
    chartPoints,
  };
}
