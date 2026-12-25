import { startTransition, useEffect, useState } from 'react';

/** Enough rows to fill any screen at once. */
export const FIRST_ROWS = 30;
/** Few enough that adding them doesn't hold up a tap or a keystroke. */
const ROWS_PER_STEP = 60;

/**
 * How many of `total` rows to render now: a first screenful at once, then
 * more in steps until all of them are there, with no user action (ADR-0031).
 * Starts over when `resetKey` changes.
 */
export function useGrowingCount(total: number, resetKey: string): number {
  const [state, setState] = useState({ resetKey, count: FIRST_ROWS });
  const count = state.resetKey === resetKey ? state.count : FIRST_ROWS;

  useEffect(() => {
    if (count >= total) return;
    // A task of its own, so the browser paints and handles input in between.
    const timer = setTimeout(() => {
      startTransition(() =>
        setState({ resetKey, count: count + ROWS_PER_STEP }),
      );
    });
    return () => clearTimeout(timer);
  }, [count, total, resetKey]);

  return Math.min(count, total);
}
