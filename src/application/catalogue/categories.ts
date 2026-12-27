/**
 * The categories in use (spec 016, ADR-0039). None is stored on its own: a
 * category is the exercises that share its name, ignoring case and accents,
 * so every write settles on the spelling and colour already in use.
 */
import type { Exercise } from '@/domain/exercise';
import { CATEGORY_COLORS } from '@/domain/exercise-category';
import type {
  CategoryColor,
  ExerciseCategory,
} from '@/domain/exercise-category';
import type { StoragePort } from '@/application/ports/storage-port';
import { StorageError } from '@/application/errors';
import { normalize } from '@/shared/fuzzy-match';

// `presentation` may not import `domain` (docs/architecture.md).
export {
  CATEGORY_COLORS,
  MAX_CATEGORY_NAME_LENGTH,
} from '@/domain/exercise-category';
export type { CategoryColor, ExerciseCategory };

export interface CategoryInUse extends ExerciseCategory {
  exerciseCount: number;
}

/** What two spellings of the same category have in common. */
export function categoryKey(name: string): string {
  return normalize(name.trim());
}

/** Alphabetical. */
export function listCategories(exercises: Exercise[]): CategoryInUse[] {
  const byKey = new Map<string, CategoryInUse>();
  for (const { category } of exercises) {
    if (!category) continue;
    const key = categoryKey(category.name);
    const known = byKey.get(key);
    if (known) known.exerciseCount += 1;
    else byKey.set(key, { ...category, exerciseCount: 1 });
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function findCategory<T extends ExerciseCategory>(
  name: string,
  categories: T[],
): T | undefined {
  const key = categoryKey(name);
  return categories.find((category) => categoryKey(category.name) === key);
}

/** `category` as `exercises` already have it, or as it is if none does. */
export function settleCategory(
  category: ExerciseCategory,
  exercises: Exercise[],
): ExerciseCategory {
  const key = categoryKey(category.name);
  for (const { category: used } of exercises) {
    if (used && categoryKey(used.name) === key) return used;
  }
  return { name: category.name.trim(), color: category.color };
}

export function withCategory(
  exercise: Exercise,
  category: ExerciseCategory | undefined,
): Exercise {
  if (category) return { ...exercise, category };
  const rest = { ...exercise };
  delete rest.category;
  return rest;
}

/** What a form changed in an exercise's category: another one, a new colour
 * for the one it showed, or `null` to leave the exercise without one. */
export type CategoryChange =
  | { name: string; color?: CategoryColor }
  | { recolored: string; color: CategoryColor }
  | null;

/** `current`, an exercise's category as stored, after `change`. Throws if a
 * new colour is for a category the exercise no longer has to itself. */
export function changeCategory(
  current: ExerciseCategory | undefined,
  change: CategoryChange,
  others: Exercise[],
): ExerciseCategory | undefined {
  if (change === null) return undefined;
  const inUse = listCategories(others);
  const own =
    current && !findCategory(current.name, inUse) ? current : undefined;
  if ('recolored' in change) {
    // The form that offered its colour is out of date.
    if (!own || categoryKey(own.name) !== categoryKey(change.recolored)) {
      throw new StorageError(
        "This exercise's category has changed, so its colour can't.",
      );
    }
    return { name: own.name, color: change.color };
  }
  // A shared colour stays with the category that is left.
  const color = change.color ?? own?.color ?? nextCategoryColor(inUse);
  return settleCategory({ name: change.name, color }, others);
}

/** Settles imported exercises against the ones that stay and one another. */
export function settleImportedCategories(
  incoming: Exercise[],
  stored: Exercise[],
): Exercise[] {
  const replaced = new Set(incoming.map(({ id }) => id));
  const settled = new Map<string, ExerciseCategory>();
  for (const { id, category } of stored) {
    if (!category || replaced.has(id)) continue;
    const key = categoryKey(category.name);
    if (!settled.has(key)) settled.set(key, category);
  }
  return incoming.map((exercise) => {
    if (!exercise.category) return exercise;
    const key = categoryKey(exercise.category.name);
    const category = settled.get(key) ?? {
      name: exercise.category.name.trim(),
      color: exercise.category.color,
    };
    settled.set(key, category);
    return withCategory(exercise, category);
  });
}

/** For a new category: the first colour not in use, if any. */
export function nextCategoryColor(
  categories: ExerciseCategory[],
): CategoryColor {
  const used = new Set(categories.map(({ color }) => color));
  return (
    CATEGORY_COLORS.find((color) => !used.has(color)) ?? CATEGORY_COLORS[0]
  );
}

/** Renames or recolours a category in all its exercises at once (FR-007), and
 * resolves to them. What `changes` leaves out stays as it is stored. The name
 * must not be another category's. */
export async function editCategory(
  storage: StoragePort,
  currentName: string,
  changes: Partial<ExerciseCategory>,
): Promise<Exercise[]> {
  const key = categoryKey(currentName);
  return storage.changeExercises((catalogue) => {
    const inUse = listCategories(catalogue);
    const current = findCategory(currentName, inUse);
    if (!current) {
      throw new StorageError(`There is no category "${currentName}" any more.`);
    }
    const category = {
      name: changes.name?.trim() ?? current.name,
      color: changes.color ?? current.color,
    };
    if (
      categoryKey(category.name) !== key &&
      findCategory(category.name, inUse)
    ) {
      throw new StorageError(
        `Another category is already called "${category.name}".`,
      );
    }
    return catalogue
      .filter(
        (exercise) =>
          exercise.category && categoryKey(exercise.category.name) === key,
      )
      .map((exercise) => withCategory(exercise, category));
  });
}
