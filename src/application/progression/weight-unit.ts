/**
 * Loads entered in different units, brought to one before they are compared
 * (spec 015 FR-001).
 */
import type { Set } from '@/domain/set';

const KG_PER_LB = 0.45359237;

export function convert(
  value: number,
  from: WeightUnit,
  to: WeightUnit,
): number {
  if (from === to) return value;
  const converted = value * (to === 'kg' ? KG_PER_LB : 1 / KG_PER_LB);
  // Without the round-off, or 5 lb entered and 5 lb converted would differ.
  return Math.round(converted * 1e6) / 1e6;
}

export type WeightUnit = 'kg' | 'lb';

export function enteredUnit(set: Set): WeightUnit | undefined {
  if (set.load.kind === 'weight') return set.load.unit;
  if (numericLoadValue(set) !== undefined) return 'kg';
  return undefined;
}

/** `set` with its load in `unit`, so that values compare by weight. */
export function inUnit(set: Set, unit: WeightUnit): Set {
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

export function numericLoadValue(set: Set): number | undefined {
  if (set.load.kind === 'weight') return set.load.value;
  if (
    set.load.kind === 'bodyweight' &&
    set.load.addedOrAssistedKg !== undefined
  ) {
    return set.load.addedOrAssistedKg;
  }
  return undefined;
}
