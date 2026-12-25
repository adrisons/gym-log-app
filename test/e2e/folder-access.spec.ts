import { expect, test } from '@playwright/test';

// ADR-0029: a later visit finds the chosen folder remembered but the
// permission gone. Stubbed on the handle's prototype, with an OPFS folder
// standing in for the one the user picked.
test('a returning visit asks to reconnect the folder before loading any data', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'File System Access is chromium-only.');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();

  // Remember a folder, as the first save does.
  await page.evaluate(async () => {
    const folder = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle('gym-log-data', { create: true });
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('gym-log');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('open failed'));
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('fileSystemHandle', 'readwrite');
      transaction
        .objectStore('fileSystemHandle')
        .put({ key: 'root', value: folder });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(new Error('put failed'));
    });
    db.close();
  });

  await page.addInitScript(() => {
    let state = 'prompt';
    Object.assign(FileSystemHandle.prototype, {
      queryPermission: () => Promise.resolve(state),
      requestPermission: () => Promise.resolve((state = 'granted')),
    });
  });
  errors.length = 0;
  await page.reload();

  await page.getByRole('button', { name: 'Reconnect folder' }).click();
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
  expect(errors).toEqual([]);
});
