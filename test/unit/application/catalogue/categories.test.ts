import { describe, expect, it } from 'vitest';
import {
  deleteCategories,
  editCategory,
  listCategories,
  nextCategoryColor,
  settleImportedCategories,
} from '@/application/catalogue/categories';
import {
  createExercise,
  restoreExercise,
  editExercise,
  editExercises,
} from '@/application/logging/use-cases';
import type { CategoryChange } from '@/application/catalogue/categories';
import type { Exercise } from '@/domain/exercise';
import type {
  CategoryColor,
  ExerciseCategory,
} from '@/domain/exercise-category';
import { categoryFill } from '@/presentation/category/category-dot';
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
    const [created] = await createExercise(storage, {
      canonicalName: 'Lunge',
      category: { name: ' légs ', color: 'plum' },
    });
    expect(created.category).toEqual(LEGS);
  });

  it('an exercise takes a category in use as it is, and can be left without one', async () => {
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a', LEGS));
    const id = 'a' as ExerciseId;
    await editExercise(storage, id, {
      category: { name: 'LEGS', color: 'plum' },
    });
    expect((await storage.getExercise(id))?.category).toEqual(LEGS);
    await editExercise(storage, id, { category: null });
    expect(await storage.getExercise(id)).not.toHaveProperty('category');
  });

  it('undoing an exercise edit keeps a colour changed since', async () => {
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a'));
    await storage.saveExercise(exercise('b', { ...LEGS, color: 'green' }));
    const [restored] = await restoreExercise(storage, {
      before: exercise('a', LEGS),
      after: exercise('a'),
    });
    expect(restored?.category?.color).toBe('green');
  });

  it.each<{
    what: string;
    edit: [ExerciseCategory | undefined, ExerciseCategory | undefined];
    recoloredFrom?: CategoryColor;
    now: ExerciseCategory | undefined;
    restored: ExerciseCategory | undefined;
  }>([
    {
      what: 'keeps a recolour made since, if the edit was about something else',
      edit: [LEGS, LEGS],
      now: { ...LEGS, color: 'green' },
      restored: { ...LEGS, color: 'green' },
    },
    {
      what: 'keeps a recolour made after its own',
      edit: [LEGS, { ...LEGS, color: 'plum' }],
      recoloredFrom: 'blue',
      now: { ...LEGS, color: 'green' },
      restored: { ...LEGS, color: 'green' },
    },
    {
      what: 'takes back its own recolour',
      edit: [LEGS, { ...LEGS, color: 'plum' }],
      recoloredFrom: 'blue',
      now: { ...LEGS, color: 'plum' },
      restored: LEGS,
    },
    {
      what: 'takes back its own recolour after a later rename',
      edit: [LEGS, { ...LEGS, color: 'plum' }],
      recoloredFrom: 'blue',
      now: { name: 'Lower', color: 'plum' },
      restored: { name: 'Lower', color: 'blue' },
    },
    {
      what: 'takes back its own change of category',
      edit: [LEGS, PUSH],
      now: { ...PUSH, color: 'green' },
      restored: LEGS,
    },
    {
      what: 'keeps a category cleared since',
      edit: [LEGS, PUSH],
      now: undefined,
      restored: undefined,
    },
    {
      what: 'takes back its own clearing',
      edit: [LEGS, undefined],
      now: undefined,
      restored: LEGS,
    },
    {
      what: 'keeps a category given after its own clearing',
      edit: [LEGS, undefined],
      now: PUSH,
      restored: PUSH,
    },
    {
      what: 'takes back the category it gave',
      edit: [undefined, LEGS],
      now: LEGS,
      restored: undefined,
    },
  ])('undoing the edit of its only exercise $what', async (example) => {
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a', example.now));
    const [before, after] = example.edit;
    const [restored] = await restoreExercise(storage, {
      before: exercise('a', before),
      after: exercise('a', after),
      ...(example.recoloredFrom && { recoloredFrom: example.recoloredFrom }),
    });
    expect(restored?.category).toEqual(example.restored);
    expect(await storage.getExercise('a' as ExerciseId)).toEqual(restored);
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

  it('leaves what the edit did not change as it is stored', async () => {
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a', { ...LEGS, color: 'green' }));
    const changed = await editCategory(storage, 'Legs', { name: 'Lower' });
    expect(changed.map(({ category }) => category)).toEqual([
      { name: 'Lower', color: 'green' },
    ]);
    const id = 'a' as ExerciseId;
    await editExercise(storage, id, { trackEffort: true });
    expect(await storage.getExercise(id)).toMatchObject({
      trackEffort: true,
      category: { name: 'Lower', color: 'green' },
    });
  });

  it.each<{
    what: string;
    stored: ExerciseCategory | undefined;
    other?: ExerciseCategory;
    change: CategoryChange;
    result: ExerciseCategory | undefined;
  }>([
    {
      what: 'a new colour keeps the stored name',
      stored: { name: 'LEGS', color: 'blue' },
      change: {
        recolored: 'Legs',
        color: 'plum',
        joins: false,
        shared: false,
      },
      result: { name: 'LEGS', color: 'plum' },
    },
    {
      what: 'a name in use takes its colour',
      stored: LEGS,
      other: PUSH,
      change: { name: 'push', color: 'plum' },
      result: PUSH,
    },
    {
      what: 'it can be cleared',
      stored: LEGS,
      change: null,
      result: undefined,
    },
  ])('in the form of an exercise, $what', async (example) => {
    const { stored, other, change, result } = example;
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a', stored));
    if (other) await storage.saveExercise(exercise('b', other));
    const id = 'a' as ExerciseId;
    await editExercise(storage, id, { category: change });
    expect((await storage.getExercise(id))?.category).toEqual(result);
  });

  it.each([
    { what: 'is gone', stored: undefined, other: undefined },
    { what: 'is now another', stored: PUSH, other: undefined },
    { what: 'is now shared', stored: LEGS, other: LEGS },
  ])(
    'refuses a colour for an exercise whose category $what',
    async ({ stored, other }) => {
      const storage = new InMemoryStorage();
      await storage.saveExercise(exercise('a', stored));
      await storage.saveExercise(exercise('b', other));
      await expect(
        editExercise(storage, 'a' as ExerciseId, {
          category: {
            recolored: 'Legs',
            color: 'plum',
            joins: false,
            shared: false,
          },
        }),
      ).rejects.toThrow(/has changed/);
    },
  );

  it('refuses to edit a category that is gone', async () => {
    const storage = new InMemoryStorage();
    await storage.saveExercise(exercise('a', PUSH));
    await expect(
      editCategory(storage, 'Legs', { color: 'plum' }),
    ).rejects.toThrow(/no category/);
  });

  it('shows an unknown colour in grey, whatever it is called', () => {
    for (const color of ['', 'constructor', '__proto__', 'pink']) {
      expect(categoryFill(color as CategoryColor)).toBe(
        'var(--color-category-none)',
      );
    }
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

  describe('one colour for all its exercises (spec 018)', () => {
    const PLUM_LEGS: ExerciseCategory = { name: 'Legs', color: 'plum' };
    const recolor: CategoryChange = {
      recolored: 'legs',
      color: 'plum',
      joins: true,
      shared: true,
    };
    const categoriesOf = async (storage: InMemoryStorage) =>
      Object.fromEntries(
        (await storage.listExercises()).map((e) => [e.id, e.category]),
      );
    const stored = async () => {
      const storage = new InMemoryStorage();
      await storage.saveExercise(exercise('a', PUSH));
      await storage.saveExercise(exercise('b', LEGS));
      await storage.saveExercise(exercise('c', LEGS));
      return storage;
    };

    it('recolours the others when an exercise joins with a new colour, and undoes both', async () => {
      const storage = await stored();
      const result = await editExercise(storage, 'a' as ExerciseId, {
        category: recolor,
      });
      expect(await categoriesOf(storage)).toEqual({
        a: PLUM_LEGS,
        b: PLUM_LEGS,
        c: PLUM_LEGS,
      });
      if (result.status !== 'saved') throw new Error('not saved');
      expect(result.changed).toHaveLength(3);
      await restoreExercise(storage, result.edit);
      expect(await categoriesOf(storage)).toEqual({
        a: PUSH,
        b: LEGS,
        c: LEGS,
      });
    });

    it('undoing keeps a colour given to the category since', async () => {
      const storage = await stored();
      const result = await editExercise(storage, 'b' as ExerciseId, {
        category: { ...recolor, joins: false },
      });
      await editCategory(storage, 'Legs', { color: 'green' });
      if (result.status !== 'saved') throw new Error('not saved');
      await restoreExercise(storage, result.edit);
      const green = { ...LEGS, color: 'green' };
      expect(await categoriesOf(storage)).toEqual({
        a: PUSH,
        b: green,
        c: green,
      });
    });

    it('a new exercise recolours the others too', async () => {
      const storage = await stored();
      const changed = await createExercise(storage, {
        canonicalName: 'Lunge',
        category: recolor,
      });
      expect(changed).toHaveLength(3);
      expect(
        listCategories(await storage.listExercises()).find(
          ({ name }) => name === 'Legs',
        ),
      ).toEqual({ ...PLUM_LEGS, exerciseCount: 3 });
    });

    it('edits several exercises, and only what is chosen', async () => {
      const storage = await stored();
      const ids = ['a', 'b', 'gone'] as ExerciseId[];
      await editExercises(storage, ids, {
        trackEffort: true,
        category: { name: 'Arms', color: 'violet' },
      });
      const arms = { name: 'Arms', color: 'violet' };
      expect(await categoriesOf(storage)).toEqual({
        a: arms,
        b: arms,
        c: LEGS,
      });
      expect(await storage.getExercise('a' as ExerciseId)).toEqual({
        ...exercise('a', { name: 'Arms', color: 'violet' }),
        trackEffort: true,
      });
      await editExercises(storage, ids, { defaultLoadType: 'none' });
      expect(await categoriesOf(storage)).toEqual({
        a: arms,
        b: arms,
        c: LEGS,
      });
      await editExercises(storage, ids, { category: null });
      expect(await categoriesOf(storage)).toEqual({ c: LEGS });
      await expect(
        editExercises(storage, ['gone' as ExerciseId], { category: null }),
      ).rejects.toThrow(/any more/);
    });

    it('deletes categories, keeping their exercises', async () => {
      const storage = await stored();
      await deleteCategories(storage, ['LEGS', 'Gone']);
      expect(await categoriesOf(storage)).toEqual({ a: PUSH });
      expect(await storage.listExercises()).toHaveLength(3);
    });
  });
});
