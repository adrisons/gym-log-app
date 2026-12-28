import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// spec 022: the two windows of issue #75, item 13, in the built app, sharing
// one IndexedDB in both browsers.
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    for (const picker of [
      'showDirectoryPicker',
      'showSaveFilePicker',
      'showOpenFilePicker',
    ]) {
      Reflect.deleteProperty(window, picker);
    }
  });
});

async function addExercise(page: Page, exercise: string) {
  await page.getByRole('button', { name: 'Add exercise to block' }).click();
  await page.getByPlaceholder('Search or create an exercise').fill(exercise);
  await page.getByRole('button', { name: exercise, exact: true }).click();
  await expect(page.getByRole('heading', { name: exercise })).toBeVisible();
}

async function logWorkout(page: Page, exercise: string) {
  await page.goto('/log');
  await addExercise(page, exercise);
  await page.getByRole('button', { name: 'Log workout' }).click();
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
}

const diaryRows = (page: Page) => page.locator('a[href*="/diary/"]');

async function rename(page: Page, name: string) {
  await page.getByRole('main').getByTitle('Rename').first().click();
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
}

test('a workout saved in two windows is not overwritten, and a deleted one stays deleted', async ({
  page,
  context,
}) => {
  await logWorkout(page, 'Bench Press');
  await diaryRows(page).first().click();
  const other = await context.newPage();
  await other.goto(page.url());

  await rename(page, 'First window');
  await rename(other, 'Second window');
  await page.getByRole('button', { name: 'Save session' }).click();
  await expect(page).toHaveURL(/\/diary$/);

  await other.getByRole('button', { name: 'Save session' }).click();
  const changed = other.getByRole('alertdialog', {
    name: 'Changed in another window',
  });
  await changed.getByRole('button', { name: 'Use the other version' }).click();
  await expect(
    other.getByRole('heading', { name: 'First window' }),
  ).toBeVisible();

  await rename(other, 'After deleting');
  await diaryRows(page).first().click();
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Workout actions' }).click();
  await page.getByRole('button', { name: 'Delete workout' }).click();
  await expect(page).toHaveURL(/\/diary$/);

  await other.getByRole('button', { name: 'Save session' }).click();
  await other
    .getByRole('alertdialog', { name: 'Deleted in another window' })
    .getByRole('button', { name: 'Leave it deleted' })
    .click();
  await expect(other).toHaveURL(/\/diary$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
  await expect(diaryRows(page)).toHaveCount(0);
});

test('two windows on the new workout do not replace each other', async ({
  page,
  context,
}) => {
  await page.goto('/log');
  const other = await context.newPage();
  await other.goto('/log');
  await expect(
    other.getByRole('button', { name: 'Add exercise to block' }),
  ).toBeVisible();

  await addExercise(page, 'Bench Press');
  await addExercise(other, 'Back Squat');
  const notice = other.getByRole('alert', { name: 'Not saved' });
  await expect(notice).toContainText(
    'Another window has an unfinished workout of its own.',
  );

  await notice.getByRole('button', { name: 'Use the other one' }).click();
  await expect(
    other.getByRole('heading', { name: 'Bench Press' }),
  ).toBeVisible();

  // Logged in one window, the other can't write over it by logging it again.
  await other.getByRole('button', { name: 'Log workout' }).click();
  await expect(other.getByRole('heading', { name: 'Diary' })).toBeVisible();
  await page.getByRole('button', { name: 'Log workout' }).click();
  await expect(page.getByRole('alert', { name: 'Not saved' })).toContainText(
    'This workout was already logged in another window.',
  );
  await page.getByRole('button', { name: 'Clear the form' }).click();
  await expect(page.getByRole('heading', { name: 'Bench Press' })).toBeHidden();
  await expect(diaryRows(other)).toHaveCount(1);
});
