/**
 * An exercise's category (spec 016, ADR-0039): a name and a colour the user
 * chose. Each exercise holds its own copy; the exercises that share a name
 * are the category (`application/catalogue/categories.ts`).
 */
export const CATEGORY_COLORS = [
  'blue',
  'orange',
  'teal',
  'plum',
  'green',
  'violet',
] as const;

export type CategoryColor = (typeof CATEGORY_COLORS)[number];

export interface ExerciseCategory {
  name: string;
  color: CategoryColor;
}

export const MAX_CATEGORY_NAME_LENGTH = 30;

export function isCategoryColor(value: unknown): value is CategoryColor {
  return (CATEGORY_COLORS as readonly unknown[]).includes(value);
}
