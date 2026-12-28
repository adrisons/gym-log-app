import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CategoriesScreen } from '@/presentation/category/categories-screen';
import { ExerciseCatalogueScreen } from '@/presentation/catalogue/exercise-catalogue-screen';
import { ScreenTitleProvider } from '@/presentation/nav/screen-title';
import { HeaderNav } from '@/presentation/nav/header-nav';
import { editCategory } from '@/application/catalogue/categories';
import { useLoggingSession } from '@/application/logging/logging-store';
import { useStorageAccess } from '@/application/storage-access';
import { useStorageStatusStore } from '@/application/storage-status-store';
import type { ExerciseCategory } from '@/domain/exercise-category';
import type { ExerciseId } from '@/domain/ids';
import { InMemoryStorage } from '../../../support';

async function open(
  path: string,
  exercises: Record<string, ExerciseCategory | undefined>,
) {
  const storage = new InMemoryStorage();
  for (const [name, category] of Object.entries(exercises)) {
    await storage.saveExercise({
      id: name as ExerciseId,
      canonicalName: name,
      aliases: [],
      ...(category && { category }),
      defaultLoadType: 'weight',
      defaultVolumeKind: 'reps',
      trackEffort: false,
      unilateral: false,
      discipline: 'Strength',
    });
  }
  useStorageAccess.getState().configure(storage);
  useLoggingSession.getState().configure(storage);
  render(
    <MemoryRouter initialEntries={[path]}>
      <ScreenTitleProvider>
        <HeaderNav />
        <Routes>
          <Route path="/exercises" element={<ExerciseCatalogueScreen />} />
          <Route path="/exercises/categories" element={<CategoriesScreen />} />
        </Routes>
      </ScreenTitleProvider>
    </MemoryRouter>,
  );
  return storage;
}

const LEGS: ExerciseCategory = { name: 'Legs', color: 'blue' };
const radio = (name: string, by: 'get' | 'query' = 'get') =>
  screen[`${by}ByRole`]('radio', { name });
const typeNewCategory = async (name: string) => {
  await userEvent.click(radio('New category')!);
  await userEvent.type(screen.getByLabelText('New category name'), name);
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });

describe('the category of an exercise (spec 016 US2)', () => {
  it('is set in the collapsed advanced settings, and shown in its row', async () => {
    const storage = await open('/exercises', { Squat: LEGS });
    await userEvent.click(button('New exercise'));
    await userEvent.type(screen.getByLabelText('Name'), 'Bench');
    expect(radio('No category', 'query')).toBeNull();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    await userEvent.click(button('Advanced settings'));
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    expect(radio('No category')).toBeChecked();
    await userEvent.click(radio('New category')!);
    expect(screen.getByLabelText('New category name')).toHaveFocus();
    expect(screen.getByText(/Give it a name/)).toBeVisible();
    expect(button('Create exercise')).toBeDisabled();
    await userEvent.keyboard('Push');
    // Not the colour that is taken.
    await userEvent.click(button('Category colour: Orange'));
    await userEvent.click(screen.getByRole('radio', { name: 'Plum' }));
    expect(button('Category colour: Plum')).toHaveFocus();
    expect(
      button('Category colour: Plum').querySelector('.color-circle'),
    ).toHaveStyle({ backgroundColor: 'var(--color-category-plum)' });
    expect(screen.queryByRole('radio', { name: 'Plum' })).toBeNull();
    await userEvent.click(button('Create exercise'));

    expect(await screen.findByText('Push')).toBeInTheDocument();
    expect((await storage.listExercises())[1]?.category).toEqual({
      name: 'Push',
      color: 'plum',
    });
  });

  it('keeps the colour of a category typed as a new one', async () => {
    await open('/exercises', { Squat: LEGS });
    await userEvent.click(button('New exercise'));
    await userEvent.click(button('Advanced settings'));
    await typeNewCategory('légs');
    expect(button('Category colour: Blue')).toBeDisabled();
    expect(
      screen.getByText(/“Legs” is already a category/),
    ).toBeInTheDocument();
  });

  it('is chosen with the arrow keys, in one Tab stop', async () => {
    await open('/exercises', {});
    await userEvent.click(button('New exercise'));
    await userEvent.click(button('Advanced settings'));
    await typeNewCategory('Push');
    await userEvent.click(button('Category colour: Blue'));
    await userEvent.tab();
    expect(screen.getByRole('radio', { name: 'Blue' })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    const last = screen.getByRole('radio', { name: 'Violet' });
    expect(last).toHaveFocus();
    expect(last).toBeChecked();
    await userEvent.keyboard('{ArrowRight}{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Orange' })).toBeChecked();
    await userEvent.tab();
    expect(
      screen.queryAllByRole('radio', { name: 'Teal' })[0],
    ).not.toHaveFocus();
    await userEvent.tab({ shift: true });
    await userEvent.keyboard('{Enter}');
    expect(button('Category colour: Orange')).toHaveFocus();
  });

  it('leaves a shared colour behind when it gets a new name', async () => {
    const storage = await open('/exercises', { Squat: LEGS, Lunge: LEGS });
    await userEvent.click(await screen.findByLabelText('Manage Squat'));
    await userEvent.click(button('Advanced settings'));
    await typeNewCategory('Push');
    await userEvent.click(button('Save changes'));
    expect(await screen.findByText('Push')).toBeInTheDocument();
    expect((await storage.listExercises())[0]?.category).toEqual({
      name: 'Push',
      color: 'orange',
    });
  });

  it('is not brought back by saving something else', async () => {
    const storage = await open('/exercises', { Squat: LEGS });
    await userEvent.click(await screen.findByLabelText('Manage Squat'));
    await editCategory(storage, 'Legs', { name: 'Lower' }); // Another tab.
    await userEvent.click(button('Advanced settings'));
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(button('Save changes'));
    expect(await screen.findByText('Lower')).toBeInTheDocument();
    expect((await storage.listExercises())[0]).toMatchObject({
      trackEffort: true,
      category: { name: 'Lower' },
    });
  });

  it('is chosen among those in use, and a new colour warns that it is for all', async () => {
    const storage = await open('/exercises', { Squat: LEGS, Lunge: LEGS });
    await userEvent.click(button('New exercise'));
    await userEvent.type(screen.getByLabelText('Name'), 'Deadlift');
    await userEvent.click(button('Advanced settings'));
    await userEvent.click(radio('Legs')!);
    expect(screen.queryByText(/This also changes/)).toBeNull();
    await userEvent.click(button('Category colour: Blue'));
    await userEvent.click(radio('Plum')!);
    expect(
      screen.getByText(
        'This also changes the colour of the other 2 exercises in “Legs”.',
      ),
    ).toBeVisible();
    await userEvent.click(button('Create exercise'));
    expect(await screen.findByText('Deadlift')).toBeInTheDocument();
    const colors = (await storage.listExercises()).map(
      ({ category }) => category?.color,
    );
    expect(colors).toEqual(['plum', 'plum', 'plum']);
  });

  it.each([false, true])(
    'changes a colour that is shared by now only after saying so (list loaded again: %s)',
    async (reloaded) => {
      const storage = await open('/exercises', { Squat: LEGS });
      await userEvent.click(await screen.findByLabelText('Manage Squat'));
      await userEvent.click(button('Advanced settings'));
      await userEvent.click(button('Category colour: Blue'));
      await userEvent.click(radio('Plum')!);
      expect(screen.queryByText(/This also changes/)).toBeNull();
      const [squat] = await storage.listExercises();
      await storage.saveExercise({
        ...squat!,
        id: 'other' as ExerciseId,
        canonicalName: 'Lunge',
      });
      if (reloaded) {
        await act(async () => {
          useStorageStatusStore.setState((state) => ({
            timesReconnected: state.timesReconnected + 1,
          }));
        });
        expect(await screen.findByText(/the other exercise in/)).toBeVisible();
        await userEvent.click(button('Save changes'));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      } else {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await userEvent.click(button('Save changes'));
        expect(await screen.findByRole('alert')).toHaveTextContent(
          /wasn.t saved/,
        );
      }
      const color = reloaded ? 'plum' : 'blue';
      expect(
        (await storage.listExercises()).map((e) => e.category?.color),
      ).toEqual([color, color]);
    },
  );

  it('is removed with “No category”', async () => {
    const storage = await open('/exercises', { Squat: LEGS });
    await userEvent.click(await screen.findByLabelText('Manage Squat'));
    await userEvent.click(button('Advanced settings'));
    expect(radio('Legs')).toBeChecked();
    await userEvent.click(radio('No category')!);
    await userEvent.click(button('Save changes'));
    await waitFor(() =>
      expect(screen.queryByText('Legs')).not.toBeInTheDocument(),
    );
    expect((await storage.listExercises())[0]).not.toHaveProperty('category');
  });
});

describe('the list of categories (spec 016 US4)', () => {
  it('is reached from Exercises, edits a category and goes back', async () => {
    await open('/exercises', {
      Squat: LEGS,
      Lunge: LEGS,
      Bench: { name: 'Push', color: 'teal' },
    });
    await userEvent.click(
      await screen.findByRole('link', { name: 'Categories' }),
    );
    expect(await screen.findByText('2 exercises')).toBeInTheDocument();

    await userEvent.click(button('Edit Legs'));
    const name = screen.getByLabelText('Name');
    await userEvent.clear(name);
    expect(button('Save changes')).toBeDisabled();
    await userEvent.type(name, 'push');
    expect(screen.getByText('“Push” is already a category.')).toBeVisible();
    expect(button('Save changes')).toBeDisabled();
    await userEvent.clear(name);
    await userEvent.type(name, 'Lower');
    await userEvent.click(button('Save changes'));
    expect(await screen.findByText('Lower')).toBeInTheDocument();
    expect(button('Edit Lower')).toHaveFocus();

    await userEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(await screen.findAllByText('Lower')).toHaveLength(2);
  });

  it('can still be saved when the list is loaded again meanwhile', async () => {
    await open('/exercises/categories', { Squat: LEGS });
    await userEvent.click(await screen.findByLabelText('Edit Legs'));
    await act(async () => {
      useStorageStatusStore.setState((state) => ({
        timesReconnected: state.timesReconnected + 1,
      }));
    });
    expect(screen.queryByText(/already a category/)).not.toBeInTheDocument();
    expect(button('Save changes')).toBeEnabled();
  });

  it('saving one does not close the form of another opened meanwhile', async () => {
    const storage = await open('/exercises/categories', {
      Squat: LEGS,
      Bench: { name: 'Push', color: 'teal' },
    });
    const save = storage.changeExercises.bind(storage);
    let finish = () => {};
    const gate = new Promise<void>((resolve) => (finish = resolve));
    vi.spyOn(storage, 'changeExercises').mockImplementationOnce(
      async (change) => {
        await gate;
        return save(change);
      },
    );
    await userEvent.click(await screen.findByLabelText('Edit Legs'));
    await userEvent.type(screen.getByLabelText('Name'), ' day');
    await userEvent.click(button('Save changes'));
    await userEvent.click(button('Cancel'));
    await userEvent.click(button('Edit Push'));
    await userEvent.type(screen.getByLabelText('Name'), 'es');
    finish();
    expect(await screen.findByText('Legs day')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Pushes');
  });

  it('is saved even if the exercises can not be read afterwards', async () => {
    const storage = await open('/exercises/categories', { Squat: LEGS });
    await userEvent.click(await screen.findByLabelText('Edit Legs'));
    await userEvent.type(screen.getByLabelText('Name'), ' day');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const read = vi
      .spyOn(storage, 'listExercises')
      .mockRejectedValue(new Error('busy'));
    await userEvent.click(button('Save changes'));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    read.mockRestore();
    expect((await storage.listExercises())[0]?.category?.name).toBe('Legs day');
  });

  it('says where to add one when there are none', async () => {
    await open('/exercises/categories', { Squat: undefined });
    expect(await screen.findByText(/No categories yet/)).toBeInTheDocument();
  });

  it('keeps the form open when the change is not saved', async () => {
    const storage = await open('/exercises/categories', { Squat: LEGS });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(storage, 'changeExercises').mockRejectedValueOnce(
      new Error('full'),
    );
    await userEvent.click(await screen.findByLabelText('Edit Legs'));
    await userEvent.type(screen.getByLabelText('Name'), 'x');
    await userEvent.click(button('Save changes'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/wasn.t saved/);
    expect(button('Save changes')).toBeEnabled();
  });

  it('warns that a change is for all, and deletes one from its form', async () => {
    const storage = await open('/exercises/categories', {
      Squat: LEGS,
      Lunge: LEGS,
    });
    await userEvent.click(await screen.findByLabelText('Edit Legs'));
    expect(screen.queryByText(/This changes for/)).toBeNull();
    await userEvent.click(button('Category colour: Blue'));
    await userEvent.click(radio('Plum')!);
    expect(
      screen.getByText('This changes for all 2 exercises in this category.'),
    ).toBeVisible();

    await userEvent.click(button('Delete category…'));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      'The 2 exercises in it stay, without a category.',
    );
    await userEvent.click(button('Delete'));
    expect(await screen.findByText(/No categories yet/)).toBeInTheDocument();
    const exercises = await storage.listExercises();
    expect(exercises.map((e) => e.category)).toEqual([undefined, undefined]);
  });

  it('deletes the selected ones', async () => {
    const storage = await open('/exercises/categories', {
      Squat: LEGS,
      Bench: { name: 'Push', color: 'teal' },
      Row: { name: 'Pull', color: 'plum' },
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Select' }),
    );
    expect(button('Delete')).toBeDisabled();
    await userEvent.click(button(/^Legs/));
    await userEvent.click(button(/^Pull/));
    expect(screen.getByText('2 categories selected')).toBeInTheDocument();
    await userEvent.click(button('Delete'));
    const dialog = screen.getByRole('alertdialog');
    const save = vi
      .spyOn(storage, 'changeExercises')
      .mockRejectedValueOnce(new Error('full'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Delete' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /wasn.t deleted/,
    );
    save.mockRestore();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Delete' }),
    );
    expect(await screen.findByLabelText('Edit Push')).toBeInTheDocument();
    expect(screen.queryByText('Legs')).toBeNull();
    expect(screen.queryByText('Pull')).toBeNull();
  });
});

describe('editing several exercises (spec 018 US2)', () => {
  it('moves the selected ones to a category, and changes nothing else', async () => {
    const storage = await open('/exercises', {
      Bench: { name: 'Push', color: 'teal' },
      Lunge: undefined,
      Squat: LEGS,
    });
    await screen.findByText('Bench');
    await userEvent.click(button('Select'));
    expect(button('Edit')).toBeDisabled();
    await userEvent.click(button(/^Lunge/));
    await userEvent.click(button(/^Squat/));
    await userEvent.click(button('Edit'));
    expect(
      screen.getByRole('dialog', { name: 'Edit 2 exercises' }),
    ).toBeVisible();
    expect(screen.getAllByRole('radio', { name: 'No change' })).toHaveLength(4);
    expect(button('Save changes')).toBeDisabled();
    await userEvent.click(radio('Push')!);

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const save = vi
      .spyOn(storage, 'changeExercises')
      .mockRejectedValueOnce(new Error('full'));
    await userEvent.click(button('Save changes'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/wasn.t saved/);
    save.mockRestore();
    const before = await storage.listExercises();
    await userEvent.click(button('Save changes'));

    await waitFor(() => expect(screen.queryByRole('toolbar')).toBeNull());
    const push = { name: 'Push', color: 'teal' };
    expect(await storage.listExercises()).toEqual(
      before.map((exercise) => ({ ...exercise, category: push })),
    );
  });
});
