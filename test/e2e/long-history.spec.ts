import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Spec 022 (issue #75 items 9 and 17), in the built app.

const LAZY_SCREENS =
  /\/assets\/(session-detail|exercise-catalogue|exercise-search)-screen-.*\.js$/;

/** IndexedDB storage everywhere, so that the test can write to it. */
async function useBrowserStorage(page: Page) {
  await page.addInitScript(() => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });
}

/** One squat workout a day, `count` days back. Returns the squat's id. */
async function logDaily(page: Page, count: number): Promise<string> {
  return page.evaluate(async (days) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('gym-log');
      open.onsuccess = () => resolve(open.result);
    });
    const squat = await new Promise<{ id: string }>((resolve) => {
      const all = db.transaction('exercises').objectStore('exercises').getAll();
      all.onsuccess = () =>
        resolve(
          (all.result as { id: string; canonicalName: string }[]).find(
            (exercise) => exercise.canonicalName === 'Back Squat',
          )!,
        );
    });
    const write = db.transaction('sessions', 'readwrite');
    for (let day = 0; day < days; day++) {
      write.objectStore('sessions').put({
        id: `s-${day}`,
        dateTime: new Date(Date.now() - (day + 1) * 86_400_000).toISOString(),
        notes: '',
        blocks: [
          {
            type: 'straightSets',
            exercises: [
              {
                exerciseId: squat.id,
                notes: '',
                sets: [
                  {
                    setKind: 'working',
                    completed: true,
                    // One clear record, long ago, with lower sessions before it.
                    load: {
                      kind: 'weight',
                      value: day === 200 ? 150 : 60 + (day % 40),
                      unit: 'kg',
                    },
                    volume: { kind: 'reps', count: 5 },
                  },
                ],
              },
            ],
          },
        ],
      });
    }
    await new Promise((resolve) => (write.oncomplete = resolve));
    return squat.id;
  }, count);
}

test('a long history shows every session and a grouped chart', async ({
  page,
}) => {
  await useBrowserStorage(page);
  await page.goto('/diary');
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
  const squat = await logDaily(page, 400);

  await page.goto(`/exercises/${squat}/progression`);

  await expect(page.locator('.progression-list > li')).toHaveCount(400);
  await expect(
    page.getByText(
      'Older than 3 months: each point is the best session of its',
    ),
  ).toBeVisible();
  // About 90 recent days, one each, and a dozen older periods.
  const dots = page.locator('.progression-chart__plot circle');
  await expect.poll(() => dots.count()).toBeGreaterThan(60);
  expect(await dots.count()).toBeLessThan(120);
  await expect(page.locator('.progression-chart__pr-dot')).toHaveCount(1);
});

test('the diary opens without the other screens, which load when opened', async ({
  page,
}) => {
  await useBrowserStorage(page);
  // Never idle, so that nothing is fetched ahead.
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 0;
  });
  const fetched: string[] = [];
  page.on('request', (request) => {
    if (LAZY_SCREENS.test(request.url())) fetched.push(request.url());
  });
  // The service worker precaches every file; its own requests don't count.
  await page.goto('/diary');
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
  expect(fetched).toEqual([]);

  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Exercises' }).click();
  await expect(page.getByText('Back Squat')).toBeVisible();
  expect(fetched).toHaveLength(1);
});

for (const [path, heading] of [
  ['/search', 'Search exercises'],
  ['/exercises', 'Exercises'],
] as const) {
  test(`a direct link to ${path} opens it`, async ({ page }) => {
    await page.goto(path);
    await expect(
      page.getByRole('heading', { name: heading, exact: true }),
    ).toBeVisible();
  });
}
