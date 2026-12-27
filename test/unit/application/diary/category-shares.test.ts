import { describe, expect, it } from 'vitest';
import { buildCategoryShares } from '@/application/diary/category-shares';
import type { Exercise } from '@/domain/exercise';

const exercises = (...names: (string | undefined)[]) =>
  names.map((name) => ({
    ...(name && { category: { name, color: 'blue' } }),
  })) as Exercise[];

const shares = (...names: (string | undefined)[]) =>
  buildCategoryShares(exercises(...names)).map(({ name, percent }) => [
    name,
    percent,
  ]);

describe('buildCategoryShares (spec 016 FR-006)', () => {
  it('is empty when no exercise has a category', () => {
    expect(shares()).toEqual([]);
    expect(shares(undefined, undefined)).toEqual([]);
  });

  it('orders by share, then name, with the uncategorised last', () => {
    expect(shares(undefined, undefined, undefined, 'Push', 'Legs')).toEqual([
      ['Legs', 20],
      ['Push', 20],
      [undefined, 60],
    ]);
    expect(shares('Push', 'Legs', 'Legs', undefined)).toEqual([
      ['Legs', 50],
      ['Push', 25],
      [undefined, 25],
    ]);
  });

  it('always adds up to 100', () => {
    expect(shares('A', 'B', 'C')).toEqual([
      ['A', 34],
      ['B', 33],
      ['C', 33],
    ]);
    expect(shares('A', 'A', 'B')).toEqual([
      ['A', 67],
      ['B', 33],
    ]);
  });
});
