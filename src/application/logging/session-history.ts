/**
 * The undo history of one session being logged or edited (ADR-0026): one
 * step per change, newest last, with no time limit. Both screens share it —
 * the new-session store keeps one for its draft, the session screen one for
 * its in-memory edits. Never persisted.
 */
import type { Exercise } from '@/domain/exercise';
import type { CategoryColor } from '@/domain/exercise-category';

/** An exercise as an edit found it and as it left it. */
export interface ExerciseEdit {
  before: Exercise;
  after: Exercise;
  /** The colour that the edit replaced in the whole category of `after`. */
  recoloredFrom?: CategoryColor;
}

export type HistoryStep<S> = {
  /** What the step did, in the words the Undo control announces. */
  label: string;
  /** Consecutive steps sharing a key count as one (a date picker reports
   * every wheel turn). */
  coalesceKey?: string;
  /** Set on a delete, to tie it to its own 5-second undo toast. */
  deleteId?: string;
} & (
  | { kind: 'session'; before: S }
  /** An exercise renamed or re-configured from within the session. */
  | ({ kind: 'exercise' } & ExerciseEdit)
);

/** Structural equality, ignoring key order. */
export function sameContent(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null
  ) {
    return false;
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => key in right && sameContent(left[key], right[key]))
  );
}

/** The history after a change from `before` to `after`; unchanged when
 * nothing actually changed. */
export function recordChange<S>(
  history: HistoryStep<S>[],
  before: S,
  after: S,
  step: { label: string; coalesceKey?: string; deleteId?: string },
): HistoryStep<S>[] {
  if (sameContent(before, after)) return history;
  const last = history.at(-1);
  if (step.coalesceKey && last?.coalesceKey === step.coalesceKey) {
    // Back where the run of changes started: nothing left to undo.
    return last.kind === 'session' && sameContent(last.before, after)
      ? history.slice(0, -1)
      : history;
  }
  return [...history, { ...step, kind: 'session', before }];
}
