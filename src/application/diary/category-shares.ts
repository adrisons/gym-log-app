/** How much of a workout each category is, by number of exercises (spec 016
 * FR-006). */
import type { Exercise } from '@/domain/exercise';
import type { CategoryColor } from '@/domain/exercise-category';
import { listCategories } from '@/application/catalogue/categories';

export interface CategoryShare {
  /** Both `undefined` for the exercises without a category. */
  name: string | undefined;
  color: CategoryColor | undefined;
  percent: number;
}

/** Whole percentages that add up to 100: what rounding down leaves over goes
 * to the largest remainders. */
function toPercentages(counts: number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  const percentages = counts.map((count) => Math.floor((count * 100) / total));
  const left = 100 - percentages.reduce((sum, percent) => sum + percent, 0);
  const byRemainder = counts
    .map((count, index) => ({ index, remainder: (count * 100) % total }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of byRemainder.slice(0, left)) {
    percentages[index] = (percentages[index] ?? 0) + 1;
  }
  return percentages;
}

/** Largest first, then by name; those without a category last. */
export function buildCategoryShares(exercises: Exercise[]): CategoryShare[] {
  // `listCategories` is alphabetical and the sort is stable.
  const categories = listCategories(exercises).sort(
    (a, b) => b.exerciseCount - a.exerciseCount,
  );
  if (categories.length === 0) return [];
  const uncategorised = exercises.filter(({ category }) => !category).length;
  const parts = [
    ...categories.map(({ name, color, exerciseCount }) => ({
      name,
      color,
      count: exerciseCount,
    })),
    ...(uncategorised > 0
      ? [{ name: undefined, color: undefined, count: uncategorised }]
      : []),
  ];
  const percentages = toPercentages(parts.map(({ count }) => count));
  return parts.map(({ name, color }, index) => ({
    name,
    color,
    percent: percentages[index] ?? 0,
  }));
}
