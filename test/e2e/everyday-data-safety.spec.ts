import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// spec 021: the everyday actions that lost data in issue #75, in the built
// app, on IndexedDB in both browsers.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    for (const picker of [
      'showDirectoryPicker',
      'showSaveFilePicker',
      'showOpenFilePicker',
    ]) {
      Reflect.deleteProperty(window, picker);
    }
  });
});

async function startWorkout(page: Page, exercise: string) {
  await page.goto('/diary');
  await page.getByRole('link', { name: 'Log session' }).click();
  await page.getByRole('button', { name: 'Add exercise to block' }).click();
  await page.getByPlaceholder('Search or create an exercise').fill(exercise);
  await page.getByRole('button', { name: exercise, exact: true }).click();
  await expect(page.getByRole('heading', { name: exercise })).toBeVisible();
}

async function finishWorkout(page: Page) {
  await page.getByRole('button', { name: 'Log workout' }).click();
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
}

const diaryRows = (page: Page) => page.locator('a[href*="/diary/"]');

test('going back or reloading with unsaved edits asks first', async ({
  page,
}) => {
  await startWorkout(page, 'Bench Press');
  await finishWorkout(page);
  await diaryRows(page).first().click();
  await page.getByRole('button', { name: 'Add block' }).click();
  const secondBlock = page.getByRole('region', { name: 'Block 2' });
  const question = page.getByRole('alertdialog', { name: 'Unsaved changes' });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await page.evaluate(() => history.back());
    await expect(question).toBeVisible();
    await expect(page).toHaveURL(/\/diary\/.+/);
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(secondBlock).toBeVisible();
  }

  const asked = page.waitForEvent('dialog');
  const reload = page.evaluate(() => location.reload()).catch(() => {});
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await reload;
  await expect(secondBlock).toBeVisible();

  await page.evaluate(() => history.back());
  await question.getByRole('button', { name: 'Save session' }).click();
  await expect(page).toHaveURL(/\/diary$/);
  await diaryRows(page).first().click();
  await expect(secondBlock).toBeVisible();
});

test('going back while typing a title asks too, and saves it', async ({
  page,
}) => {
  await startWorkout(page, 'Bench Press');
  await finishWorkout(page);
  await diaryRows(page).first().click();
  await page.getByRole('main').getByTitle('Rename').first().click();
  await page.keyboard.type('Push day');
  await page.evaluate(() => history.back());
  await page
    .getByRole('alertdialog', { name: 'Unsaved changes' })
    .getByRole('button', { name: 'Save session' })
    .click();
  await expect(page).toHaveURL(/\/diary$/);
  await expect(diaryRows(page).first()).toContainText('Push day');
});

test('a workout dated tomorrow is in the diary and in the backup, and restoring it elsewhere duplicates nothing', async ({
  page,
  browser,
}) => {
  await startWorkout(page, 'Bench Press');
  const tomorrow = new Date(Date.now() + 86_400_000);
  const day = [
    tomorrow.getFullYear(),
    String(tomorrow.getMonth() + 1).padStart(2, '0'),
    String(tomorrow.getDate()).padStart(2, '0'),
  ].join('-');
  await page.getByLabel('Session date & time').fill(`${day}T10:00`);
  await expect(page.getByText('This date is in the future')).toBeVisible();
  await finishWorkout(page);
  await expect(diaryRows(page)).toHaveCount(1);

  await page.goto('/settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export data' }).click();
  const backup = await readFile(await (await download).path());
  expect(
    (JSON.parse(backup.toString()) as { sessions: [] }).sessions,
  ).toHaveLength(1);

  const context = await browser.newContext();
  const other = await context.newPage();
  await other.addInitScript(() => {
    Reflect.deleteProperty(window, 'showDirectoryPicker');
    Reflect.deleteProperty(window, 'showOpenFilePicker');
  });
  await other.goto(new URL('/settings', page.url()).href);
  const chooser = other.waitForEvent('filechooser');
  await other.getByRole('button', { name: 'Import data' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: backup,
  });
  await expect(
    other.getByText('12 exercises you haven’t used here'),
  ).toBeVisible();
  await other.getByRole('button', { name: 'Confirm import' }).click();
  await expect(other.getByText('Import complete.')).toBeVisible();

  await other.goto(new URL('/exercises', page.url()).href);
  await expect(other.getByText('Bench Press', { exact: true })).toHaveCount(1);
  await other.goto(new URL('/diary', page.url()).href);
  await expect(diaryRows(other)).toHaveCount(1);
  await context.close();
});

// spec 022 US1: the same undo, wherever a workout is deleted from.
test('a workout deleted from its own screen can be undone, however long the diary', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 500 });
  for (let n = 0; n < 4; n += 1) {
    await startWorkout(page, 'Bench Press');
    await finishWorkout(page);
  }
  await diaryRows(page).first().click();
  await page.getByRole('button', { name: 'Workout actions' }).click();
  await page.getByRole('button', { name: 'Delete workout' }).click();

  await expect(page).toHaveURL(/\/diary$/);
  await expect(diaryRows(page)).toHaveCount(3);
  const undo = page.getByRole('button', { name: 'Undo' });
  await expect(undo).toBeInViewport({ ratio: 1 });
  // Nothing over it either: the click lands.
  await undo.click();
  await expect(diaryRows(page)).toHaveCount(4);
});
