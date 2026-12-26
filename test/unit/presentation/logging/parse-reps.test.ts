import { describe, expect, it } from 'vitest';
import { parseReps } from '@/presentation/logging/volume-input';

describe('parseReps (ADR-0034)', () => {
  it('reads a whole number, capped at 999', () => {
    expect(parseReps('12')).toBe(12);
    expect(parseReps('5000')).toBe(999);
  });

  it.each(['', '0', '-5', '1.5', '1e2', '8a'])(
    'treats "%s" as not set rather than trimming it into a number',
    (raw) => {
      expect(parseReps(raw)).toBeUndefined();
    },
  );
});
