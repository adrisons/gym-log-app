/**
 * Upper bounds for free-entry inputs (ADR-0020). They exist so an absurd
 * value can't blow out a row's layout — they are UI limits, not domain
 * invariants (`domain/` still accepts any valid value, so an older or
 * imported record above a limit stays readable and editable as-is).
 */

/** Longest name for a workout, a block or an exercise. */
export const MAX_NAME_LENGTH = 60;
/** Largest typed weight, in the user's unit (kg or lb). */
export const MAX_WEIGHT = 999;
/** Largest typed rep count (the reps wheel's own range is separate). */
export const MAX_REPS_TYPED = 999;
/** Largest typed duration, in seconds (about 27 hours). */
export const MAX_DURATION_SECONDS = 99_999;
/** Largest typed distance, in metres. */
export const MAX_DISTANCE_METRES = 999_999;

/** Clamps a parsed number into `[min, max]`. */
export function clampTo(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
