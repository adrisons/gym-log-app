import { describe, expect, it } from 'vitest';
import {
  editCategory,
  listCategories,
  nextCategoryColor,
  settleImportedCategories,
} from '@/application/catalogue/categories';
import {
  createExercise,
  restoreExercise,
  updateExerciseTemplate,
} from '@/application/logging/use-cases';
import type { Exercise } from '@/domain/exercise';
import type { ExerciseCategory } from '@/domain/exercise-category';
import type { ExerciseId } from '@/domain/ids';
import { InMemoryStorage } from '../../../support';

const LEGS: ExerciseCategory = { name: 'Legs', color: 'blue' };
const PUSH: ExerciseCategory = { name: 'Push', color: 'teal' };

function exercise(id: string, category?: ExerciseCategory): Exercise {
  return {
    id: id as ExerciseId,
    canonicalName: id,
    aliases: [],
    ...(category && { category }),
    defaultLoadType: 'weight',
    defaultVolumeKind: 'reps',
    trackEffort: false,
    unilateral: false,
    discipline: 'Strength',
  };
}

const template = (category: ExerciseCategory | undefined) => ({
  defaultLoadType: 'weight' as const,
  defaultVolumeKind: 'reps' as const,
  trackEffort: false,
  category,
});

describe('categories (spec 016)', () => {
  it('lists each category once, by name, with its exercises', () => {
    expect(
      listCategories([
        exercise('a', PUSH),
        exercise('b', LEGS),
        exercise('c', LEGS),
        exercise('d'),
      ]),
    ).toEqual([
      { ...LEGS, exerciseCount: 2 },
      { ...PUSH, exerciseCount: 1 },
    ]);
  });

  it('starts a new category on a colour not in use, if there is one', () => {
    expect(nextCategoryColor([])).toBe('blue');
    expect(nextCategoryColor([LEGS])).toBe('orange');
  });

  it('a new exercise takes the spelling and colour already in use', async () => {
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a', LEGS));
    const created = await createExercise(storage, {
      canonicalName: 'Lunge',
      category: { name: ' légs ', color: 'plum' },
    });
    expect(created.category).toEqual(LEGS);
  });

  it('the only exercise of a category can respell, recolour and clear it', async () => {
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a', LEGS));
    const id = 'a' as ExerciseId;
    await updateExerciseTemplate(
      storage,
      id,
      template({ name: 'LEGS', color: 'plum' }),
    );
    expect((await storage.getExercise(id))?.category).toEqual({
      name: 'LEGS',
      color: 'plum',
    });
    await updateExerciseTemplate(storage, id, template(undefined));
    expect(await storage.getExercise(id)).not.toHaveProperty('category');
  });

  it('undoing an exercise edit keeps a colour changed since', async () => {
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a'));
    await storage.saveExercise(exercise('b', { ...LEGS, color: 'green' }));
    const restored = await restoreExercise(storage, exercise('a', LEGS));
    expect(restored.category?.color).toBe('green');
  });

  it('editing one changes all its exercises and no other', async () => {
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a', LEGS));
    await storage.saveExercise(exercise('b', LEGS));
    await storage.saveExercise(exercise('c', PUSH));
    await editCategory(storage, 'legs', { name: ' Lower ', color: 'violet' });
    const all = await storage.listExercises();
    expect(all.map(({ category }) => category)).toEqual([
      { name: 'Lower', color: 'violet' },
      { name: 'Lower', color: 'violet' },
      PUSH,
    ]);
  });

  it("refuses another category's name, but not its own respelled", async () => {
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a', LEGS));
    await storage.saveExercise(exercise('b', PUSH));
    await expect(
      editCategory(storage, 'Legs', { name: 'push', color: 'blue' }),
    ).rejects.toThrow(/already called/);
    await editCategory(storage, 'Legs', { name: 'LEGS', color: 'blue' });
    expect(listCategories(await storage.listExercises())[0]?.name).toBe('LEGS');
  });

  it('imported exercises settle on what stays, then on the first in the file', () => {
    const settled = settleImportedCategories(
      [
        exercise('a', { name: 'legs', color: 'plum' }),
        exercise('b', { name: 'Push', color: 'green' }),
        exercise('c', { name: 'PUSH', color: 'orange' }),
      ],
      // "a" is replaced, so its category doesn't count; "z" stays.
      [exercise('a', PUSH), exercise('z', LEGS)],
    );
    expect(settled.map(({ category }) => category)).toEqual([
      LEGS,
      { name: 'Push', color: 'green' },
      { name: 'Push', color: 'green' },
    ]);
  });
});
