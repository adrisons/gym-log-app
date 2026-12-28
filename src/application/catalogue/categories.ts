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

/** What a form changed in the category of the exercises it edits: another one,
 * a new colour for one in use, or `null` to leave them without one. */
export type CategoryChange =
  | ExerciseCategory
  | {
      recolored: string;
      color: CategoryColor;
      /** The exercises move to that category, rather than being in it. */
      joins: boolean;
      /** The form said that other exercises get the colour too. */
      shared: boolean;
    }
  | null;

/** `edited` and `others` are the whole catalogue as stored. Returns the edited
 * exercises after `change`, and then the others that it recoloured. Throws if
 * a new colour is for a category that is gone, that the exercises left, or that
 * others share without the form having said so. */
export function applyCategoryChange(
  edited: Exercise[],
  change: CategoryChange,
  others: Exercise[],
): Exercise[] {
  if (change === null) {
    return edited.map((exercise) => withCategory(exercise, undefined));
  }
  const catalogue = [...edited, ...others];
  if (!('recolored' in change)) {
    const category = settleCategory(change, catalogue);
    return edited.map((exercise) => withCategory(exercise, category));
  }
  const current = findCategory(change.recolored, listCategories(catalogue));
  const recolored = others.filter(
    (exercise) => current && isInCategory(exercise, current.name),
  );
  if (
    !current ||
    (!change.joins && !edited.every((e) => isInCategory(e, current.name))) ||
    (!change.shared && recolored.length > 0)
  ) {
    // The form that offered its colour is out of date.
    throw new StorageError(
      `The category "${change.recolored}" has changed, so its colour can't.`,
    );
  }
  const category = { name: current.name, color: change.color };
  return [...edited, ...recolored].map((exercise) =>
    withCategory(exercise, category),
  );
}

export function isInCategory({ category }: Exercise, name: string): boolean {
  return (
    category !== undefined && categoryKey(category.name) === categoryKey(name)
  );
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
      .filter((exercise) => isInCategory(exercise, currentName))
      .map((exercise) => withCategory(exercise, category));
  });
}

/** Leaves the exercises of these categories without one, all at once, and
 * resolves to them (spec 018 FR-004). One that is already gone is skipped. */
export async function deleteCategories(
  storage: StoragePort,
  names: string[],
): Promise<Exercise[]> {
  return storage.changeExercises((catalogue) =>
    catalogue
      .filter((exercise) => names.some((name) => isInCategory(exercise, name)))
      .map((exercise) => withCategory(exercise, undefined)),
  );
}
