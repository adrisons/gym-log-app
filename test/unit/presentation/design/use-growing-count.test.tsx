import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  FIRST_ROWS,
  useGrowingCount,
} from '@/presentation/design/use-growing-count';

function render(total: number) {
  return renderHook(({ rows, key }) => useGrowingCount(rows, key), {
    initialProps: { rows: total, key: '' },
  });
}

/** Lets every pending step run, each scheduling the next. */
function settle() {
  for (let step = 0; step < 30; step += 1) {
    act(() => {
      vi.runOnlyPendingTimers();
    });
  }
}

describe('useGrowingCount (ADR-0032)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts with a screenful and reaches every row by itself', () => {
    const { result } = render(1000);
    expect(result.current).toBe(FIRST_ROWS);
    settle();
    expect(result.current).toBe(1000);
  });

  it('shows a short list at once', () => {
    expect(render(5).result.current).toBe(5);
  });

  it('starts over for a new key and completes again', () => {
    const { result, rerender } = render(1000);
    settle();
    rerender({ rows: 600, key: 'squat' });
    expect(result.current).toBe(FIRST_ROWS);
    settle();
    expect(result.current).toBe(600);
  });

  it('starts over after a short list too', () => {
    const { result, rerender } = render(1000);
    settle();
    rerender({ rows: 3, key: 'squat' });
    expect(result.current).toBe(3);
    rerender({ rows: 1000, key: '' });
    expect(result.current).toBe(FIRST_ROWS);
  });

  it('keeps the rows shown when the list only loses one', () => {
    const { result, rerender } = render(1000);
    settle();
    rerender({ rows: 999, key: '' });
    expect(result.current).toBe(999);
  });
});
