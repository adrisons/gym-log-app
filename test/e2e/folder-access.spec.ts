import { expect, test } from '@playwright/test';

// ADR-0029: a later visit finds the chosen folder remembered but the
// permission gone. The remembered row holds a marker that the reload swaps for
// a stand-in over an OPFS folder: CI's Chromium crashes reading a real
// directory handle back from IndexedDB (see FileSystemStorageAdapter).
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
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('gym-log');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('open failed'));
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('fileSystemHandle', 'readwrite');
      transaction
        .objectStore('fileSystemHandle')
        .put({ key: 'root', value: { standIn: true } });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(new Error('put failed'));
    });
    db.close();
  });

  await page.addInitScript(() => {
    let state = 'prompt';
    const folder = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle(
        'gym-log-data',
        { create: true },
      );
    const standIn = {
      name: 'gym-log-data',
      queryPermission: () => Promise.resolve(state),
      requestPermission: () => Promise.resolve((state = 'granted')),
      getFileHandle: async (name: string, options?: FileSystemGetFileOptions) =>
        (await folder()).getFileHandle(name, options),
      getDirectoryHandle: async (
        name: string,
        options?: FileSystemGetDirectoryOptions,
      ) => (await folder()).getDirectoryHandle(name, options),
      entries: async function* () {
        yield* (await folder()).entries();
      },
      removeEntry: async (name: string) => (await folder()).removeEntry(name),
    };
    const result = Object.getOwnPropertyDescriptor(
      IDBRequest.prototype,
      'result',
    )!;
    Object.defineProperty(IDBRequest.prototype, 'result', {
      ...result,
      get() {
        const row = result.get!.call(this) as {
          value?: { standIn?: boolean };
        };
        return row?.value?.standIn ? { ...row, value: standIn } : row;
      },
    });
  });
  errors.length = 0;
  await page.reload();

  await page.getByRole('button', { name: 'Reconnect folder' }).click();
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
  expect(errors).toEqual([]);
});
