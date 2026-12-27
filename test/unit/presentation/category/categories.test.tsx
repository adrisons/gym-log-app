import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CategoriesScreen } from '@/presentation/category/categories-screen';
import { ExerciseCatalogueScreen } from '@/presentation/catalogue/exercise-catalogue-screen';
import { ScreenTitleProvider } from '@/presentation/nav/screen-title';
import { HeaderNav } from '@/presentation/nav/header-nav';
import { useLoggingSession } from '@/application/logging/logging-store';
import { useStorageAccess } from '@/application/storage-access';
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
const button = (name: string | RegExp) => screen.getByRole('button', { name });

describe('the category of an exercise (spec 016 US2)', () => {
  it('is set in the collapsed advanced settings, and shown in its row', async () => {
    const storage = await open('/exercises', { Squat: LEGS });
    await userEvent.click(button('New exercise'));
    await userEvent.type(screen.getByLabelText('Name'), 'Bench');
    expect(screen.queryByLabelText('Category')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    await userEvent.click(button('Advanced settings'));
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Category'), 'Push');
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

  it('takes the colour of a category in use, and says where to change it', async () => {
    await open('/exercises', { Squat: LEGS });
    await userEvent.click(button('New exercise'));
    await userEvent.click(button('Advanced settings'));
    await userEvent.type(screen.getByLabelText('Category'), 'légs');
    expect(button('Category colour: Blue')).toBeDisabled();
    expect(screen.getByText(/Other exercises use “Legs”/)).toBeInTheDocument();
  });

  it('is cleared by emptying the field', async () => {
    const storage = await open('/exercises', { Squat: LEGS });
    await userEvent.click(await screen.findByLabelText('Manage Squat'));
    await userEvent.click(button('Advanced settings'));
    await userEvent.clear(screen.getByLabelText('Category'));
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

    await userEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(await screen.findAllByText('Lower')).toHaveLength(2);
  });

  it('says where to add one when there are none', async () => {
    await open('/exercises/categories', { Squat: undefined });
    expect(await screen.findByText(/No categories yet/)).toBeInTheDocument();
  });

  it('keeps the form open when the change is not saved', async () => {
    const storage = await open('/exercises/categories', { Squat: LEGS });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(storage, 'importBulk').mockRejectedValueOnce(new Error('full'));
    await userEvent.click(await screen.findByLabelText('Edit Legs'));
    await userEvent.click(button('Save changes'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/wasn.t saved/);
    expect(button('Save changes')).toBeEnabled();
  });
});
