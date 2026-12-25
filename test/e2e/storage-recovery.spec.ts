import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// spec 011: the failures reproduced in issue #57, in the built app. The
// folder dialog is replaced by one over OPFS that the test can cancel.
test.beforeEach(({ browserName }) => {
  test.skip(browserName !== 'chromium', 'File System Access is chromium-only.');
});

declare global {
  interface Window {
    __folderDialog: 'cancel' | 'accept';
    __noSpace: boolean;
  }
}

async function stubFolder(page: Page) {
  await page.addInitScript(() => {
    window.__folderDialog = 'cancel';
    window.__noSpace = false;
    window.showDirectoryPicker = async () => {
      if (window.__folderDialog === 'cancel') {
        throw new DOMException('closed', 'AbortError');
      }
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle('gym-log-data', { create: true });
    };
    const write = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = function (options) {
      return window.__noSpace
        ? Promise.reject(new DOMException('full', 'QuotaExceededError'))
        : write.call(this, options);
    };
  });
}

async function writeToFolder(page: Page, name: string, text: string) {
  await page.evaluate(
    async ([fileName, content]) => {
      const root = await navigator.storage.getDirectory();
      const folder = await root.getDirectoryHandle('gym-log-data', {
        create: true,
      });
      const sessions = await folder.getDirectoryHandle('sessions', {
        create: true,
      });
      const file = await sessions.getFileHandle(fileName!, { create: true });
      const writable = await file.createWritable();
      await writable.write(content!);
      await writable.close();
    },
    [name, text],
  );
}

async function logAnExercise(page: Page) {
  await page.goto('/log');
  await page.getByRole('button', { name: 'Add exercise to block' }).click();
  await page.getByPlaceholder('Search or create an exercise').fill('Cable Fly');
  await page.getByText('Create "Cable Fly"').click();
  await expect(page.getByRole('heading', { name: 'Cable Fly' })).toBeVisible();
}

const logWorkout = (page: Page) =>
  page.getByRole('button', { name: 'Log workout' });
const notSaved = (page: Page) =>
  page.getByRole('status', { name: 'Not saved yet' });

test('a workout logged without a folder is not announced as saved, and choosing one saves it', async ({
  page,
}) => {
  await stubFolder(page);
  await logAnExercise(page);
  await expect(notSaved(page)).toBeVisible();
  await logWorkout(page).click();

  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
  await expect(page.getByText('Cable Fly')).toBeVisible();
  await expect(page.getByText('Session saved')).toHaveCount(0);

  await page.evaluate(() => (window.__folderDialog = 'accept'));
  await page.getByRole('button', { name: 'Choose folder' }).click();
  await expect(notSaved(page)).toHaveCount(0);
  await expect(page.getByText('Cable Fly')).toBeVisible();
  const saved = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('gym-log-data');
    const sessions = await folder.getDirectoryHandle('sessions');
    let count = 0;
    for await (const name of sessions.keys()) count += name ? 1 : 0;
    return count;
  });
  expect(saved).toBe(1);
});

test('a workout that does not fit on the device stays on the form', async ({
  page,
}) => {
  await stubFolder(page);
  await page.addInitScript(() => (window.__folderDialog = 'accept'));
  await logAnExercise(page);
  await page.evaluate(() => (window.__noSpace = true));
  await logWorkout(page).click();

  await expect(page.getByRole('alert', { name: 'Not saved' })).toContainText(
    'Your workout wasn’t saved. It’s still here. Your device is out of space',
  );
  await expect(page.getByRole('heading', { name: 'Cable Fly' })).toBeVisible();

  await page.evaluate(() => (window.__noSpace = false));
  await logWorkout(page).click();
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
  await expect(page.getByText('Cable Fly')).toBeVisible();
});

test('a damaged file is named and the rest of the diary is shown', async ({
  page,
}) => {
  await stubFolder(page);
  await page.addInitScript(() => (window.__folderDialog = 'accept'));
  await page.goto('/diary');
  await writeToFolder(page, 'broken.json', '{"id": "half');
  await logAnExercise(page);
  await logWorkout(page).click();

  await expect(
    page.getByRole('status', { name: 'Files that can’t be read' }),
  ).toContainText('sessions/broken.json');
  await expect(page.getByText('Cable Fly')).toBeVisible();
});
