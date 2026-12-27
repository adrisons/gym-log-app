import type { Load } from '@/domain/load';

/**
 * Orders bodyweight loads (spec 017 FR-005): bodyweight alone sits at 0,
 * between added (positive) and assisted (negative).
 */
export function bodyweightLoadValue(load: Load): number | undefined {
  return load.kind === 'bodyweight' ? (load.addedOrAssistedKg ?? 0) : undefined;
}
