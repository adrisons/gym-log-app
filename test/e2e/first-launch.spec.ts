import { expect, test } from '@playwright/test';

// Spec 020 (issue #75 item 5), in the built app: Chrome can't open the folder
// dialog at startup, and the samples must be there all the same.
test('a first launch offers the samples, and the first save stores them', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'File System Access is chromium-only.');
  // Refused until the test taps, as the browser does at startup. Not by
  // `userActivation`: Playwright grants it whenever it reads the page.
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => {
      if (!(window as { __tapped?: boolean }).__tapped) {
        throw new DOMException('needs a tap', 'SecurityError');
      }
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle('gym-log-data', { create: true });
    };
  });

  await page.goto('/exercises');
  await expect(page.getByText('Back Squat')).toBeVisible();
  await expect(page.getByText('Bicep Curl')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Not saved yet' })).toHaveCount(
    0,
  );

  await page.goto('/log');
  await page.getByRole('button', { name: 'Add exercise to block' }).click();
  await page.getByPlaceholder('Search or create an exercise').fill('Bench');
  await page.evaluate(
    () => ((window as { __tapped?: boolean }).__tapped = true),
  );
  await page.getByText('Bench Press').click();
  await page.getByRole('button', { name: 'Log workout' }).click();
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
  await expect(page.getByText('Bench Press')).toBeVisible();

  const stored = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('gym-log-data');
    const file = await folder.getFileHandle('exercises.json');
    const catalogue = JSON.parse(await (await file.getFile()).text()) as {
      canonicalName: string;
    }[];
    return catalogue.map((exercise) => exercise.canonicalName);
  });
  expect(stored).toHaveLength(12);
  expect(stored).toContain('Bench Press');
});
