import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { celebrate } from '../../../../src/presentation/design/celebrate';
import { CELEBRATION_MS } from '../../../../src/presentation/design/tokens';

// ADR-0025: confetti replaces the "Session saved" toast.

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const pieces = () => document.querySelectorAll<HTMLElement>('.confetti__piece');

describe('celebrate', () => {
  it('shoots confetti from the given point and removes it within a second', () => {
    celebrate({ x: 120, y: 700 }, 'Session saved');

    expect(pieces().length).toBeGreaterThan(0);
    expect(pieces()[0]!.style.left).toBe('120px');
    expect(pieces()[0]!.style.top).toBe('700px');

    vi.advanceTimersByTime(CELEBRATION_MS);
    expect(CELEBRATION_MS).toBeLessThanOrEqual(1000);
    expect(document.body.childElementCount).toBe(0);
  });

  it('states the save to assistive tech', () => {
    celebrate({ x: 0, y: 0 }, 'Session saved');
    vi.advanceTimersByTime(0);

    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      'Session saved',
    );
  });

  it('under reduced motion shows only the words, then removes them', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduced-motion'),
    }));

    celebrate({ x: 0, y: 0 }, 'Session saved');

    expect(pieces()).toHaveLength(0);
    vi.advanceTimersByTime(CELEBRATION_MS * 2);
    expect(document.body.childElementCount).toBe(0);
  });
});
