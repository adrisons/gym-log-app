import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

// Spec 019 (issue #75, items 6-8): what only a real browser can tell.

test.beforeEach(async ({ page }) => {
  // The IndexedDB path in every browser: no folder picker to answer.
  await page.addInitScript(() => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });
  // Screens fade in, and a half-faded colour would be judged.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/** One registered workout with two sets of a seeded exercise. */
async function logWorkout(page: Page): Promise<void> {
  await page.goto('/log');
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByPlaceholder('Search or create an exercise').fill('Deadlift');
  await page.getByRole('button', { name: 'Deadlift', exact: true }).click();
  for (const weight of ['100', '110']) {
    const add = page.locator('.set-add-button');
    if (await add.isVisible()) await add.click();
    await page.getByRole('spinbutton', { name: /reps/i }).fill('5');
    await page.getByRole('spinbutton', { name: /weight/i }).fill(weight);
    await page.getByRole('spinbutton', { name: /weight/i }).press('Enter');
    await expect(
      page.getByRole('button', { name: `5 ${weight}kg, Edit set` }),
    ).toBeVisible();
  }
}

async function register(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Log workout' }).click();
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
}

async function expectNoViolations(page: Page, where: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => ({
      where,
      rule: v.id,
      targets: v.nodes.map((n) => n.target.join(' ')),
    })),
  ).toEqual([]);
}

async function goTo(page: Page, destination: string): Promise<void> {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: destination }).click();
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`no screen has accessibility violations in the ${colorScheme} theme`, async ({
    page,
  }) => {
    test.slow();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await logWorkout(page);
    await expectNoViolations(page, 'new session');
    await register(page);
    await expectNoViolations(page, 'diary');

    await page.getByRole('button', { name: 'Menu' }).click();
    await expectNoViolations(page, 'menu open');
    await page.keyboard.press('Escape');

    await page.locator('.diary-screen a[href*="/diary/"]').first().click();
    await expect(
      page.getByRole('button', { name: 'Save session' }),
    ).toBeVisible();
    await expectNoViolations(page, 'session');
    await page.getByRole('link', { name: 'Back' }).click();

    await goTo(page, 'Insights');
    await expect(page.getByRole('heading', { name: 'Insights' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Trained days' }),
    ).toBeVisible();
    await expectNoViolations(page, 'insights');

    await goTo(page, 'Exercises');
    await expect(
      page.getByRole('button', { name: 'New exercise' }),
    ).toBeVisible();
    await expectNoViolations(page, 'exercises');
    await page.getByRole('button', { name: 'New exercise' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectNoViolations(page, 'exercise dialog');
    await page.keyboard.press('Escape');

    await goTo(page, 'Settings');
    await expect(page.getByText(/may delete it|agreed to keep/)).toBeVisible();
    await expectNoViolations(page, 'settings');

    await page.goto('/search');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoViolations(page, 'search');
    await page.goto('/exercises/categories');
    await expect(
      page.getByRole('heading', { name: 'Categories' }),
    ).toBeVisible();
    await expectNoViolations(page, 'categories');
  });
}

test('each screen names the page and takes focus on arrival', async ({
  page,
}) => {
  await page.goto('/diary');
  await expect(page).toHaveTitle('Diary · gym-log');
  await expect(page.getByRole('heading', { name: 'Diary' })).not.toBeFocused();

  for (const name of ['Insights', 'Exercises', 'Settings', 'Diary']) {
    await goTo(page, name);
    await expect(page).toHaveTitle(`${name} · gym-log`);
    await expect(page.getByRole('heading', { name, level: 1 })).toBeFocused();
  }

  await page.getByRole('link', { name: 'Log session' }).click();
  await expect(page).toHaveTitle('New session · gym-log');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

/** Every point of the 44px square around the middle of `control` reaches it. */
async function expectTargetSize(control: Locator): Promise<void> {
  await control.scrollIntoViewIfNeeded();
  const misses = await control.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const x = box.x + box.width / 2;
    // The column headings grow upwards only, so the first set keeps its own.
    const y = element.matches('.sets-header-cell__button')
      ? box.bottom - 22
      : box.y + box.height / 2;
    // The edges and, inside what a rounded corner cuts off, the diagonals.
    const offsets = [
      [0, 0],
      [-21, 0],
      [21, 0],
      [0, -21],
      [0, 21],
    ].concat([
      [-15, -15],
      [15, -15],
      [-15, 15],
      [15, 15],
    ]);
    return offsets.flatMap(([dx, dy]) => {
      const hit = document.elementFromPoint(x + dx!, y + dy!);
      return element.contains(hit) ? [] : [`${dx},${dy}: ${hit?.className}`];
    });
  });
  expect(misses).toEqual([]);
}

test('small controls answer across the target size without crowding others', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await logWorkout(page);

  await expectTargetSize(
    page.getByRole('button', { name: 'Collapse Block 1' }),
  );
  await expectTargetSize(
    page.getByRole('button', { name: 'Block 1', exact: true }),
  );
  await expectTargetSize(
    page.getByRole('button', { name: 'Reps', exact: true }),
  );
  await expectTargetSize(
    page.getByRole('button', { name: 'Load', exact: true }),
  );
  // The neighbours keep theirs.
  await expectTargetSize(page.getByRole('button', { name: 'Block 1 actions' }));
  await expectTargetSize(
    page.getByRole('button', { name: 'Deadlift actions' }),
  );
  await expectTargetSize(
    page.getByRole('button', { name: '5 100kg, Edit set' }),
  );
});

/** WCAG contrast of two `rgb()` colours. */
function contrast(a: string, b: string): number {
  const luminance = (colour: string) => {
    const [r, g, bl] = colour
      .match(/\d+/g)!
      .slice(0, 3)
      .map((channel) => {
        const c = Number(channel) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

test('the progression chart is described, and its labels can be read in the dark', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await logWorkout(page);
  await register(page);
  await goTo(page, 'Exercises');
  await page.getByRole('link', { name: 'Deadlift', exact: true }).click();

  const chart = page.getByRole('application', { name: /chart$/ });
  await expect(chart).toHaveAccessibleDescription(/1 session: .+ kg on /);
  await expect(page).toHaveTitle('Deadlift · gym-log');

  const label = page.locator('.recharts-cartesian-axis-tick-value').first();
  const fill = await label.evaluate((el) => getComputedStyle(el).fill);
  // The darkest and lightest ground a card's glass shows over the canvas.
  const ground = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.color = 'var(--color-surface-raised)';
    document.body.append(probe);
    return getComputedStyle(probe).color;
  });
  expect(contrast(fill, ground)).toBeGreaterThanOrEqual(4.5);
  await expectNoViolations(page, 'progression');
});

test('nothing is asked of another site, and the typefaces work offline', async ({
  page,
  context,
  baseURL,
  browserName,
}) => {
  const elsewhere: string[] = [];
  context.on('request', (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith(baseURL!)) elsewhere.push(url);
  });
  const loadedFaces = () =>
    page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts]
        .filter((face) => face.status === 'loaded')
        .map((face) => face.family.replaceAll('"', ''));
    });

  await page.goto('/diary');
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
  await expect.poll(loadedFaces).toContain('Manrope Variable');
  expect(await loadedFaces()).toContain('Newsreader Variable');

  // Offline reload through the service worker; Playwright's WebKit can't.
  if (browserName === 'chromium') {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
    await expect.poll(loadedFaces).toContain('Manrope Variable');
    expect(await loadedFaces()).toContain('Newsreader Variable');
  }
  expect(elsewhere).toEqual([]);
});

test('the status bar and native controls follow a theme chosen by hand', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/settings');
  const shown = () =>
    page.evaluate(() => ({
      statusBar: [
        ...document.querySelectorAll<HTMLMetaElement>(
          'meta[name="theme-color"]',
        ),
      ].map((meta) => meta.content),
      controls: getComputedStyle(document.documentElement).colorScheme,
    }));

  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect.poll(shown).toEqual({
    statusBar: ['#0a0c12', '#0a0c12'],
    controls: 'dark',
  });
  await page.getByRole('radio', { name: 'Light' }).click();
  await expect.poll(shown).toEqual({
    statusBar: ['#fafcfc', '#fafcfc'],
    controls: 'light',
  });
});

test('every icon the app names is served as an image', async ({ page }) => {
  await page.goto('/diary');
  const icons = await page.evaluate(async () => {
    const manifest = (await (await fetch('/manifest.webmanifest')).json()) as {
      icons: { src: string }[];
    };
    const links = [
      ...document.querySelectorAll<HTMLLinkElement>(
        'link[rel="icon"], link[rel="apple-touch-icon"]',
      ),
    ].map((link) => link.href);
    return [...links, ...manifest.icons.map((icon) => icon.src)];
  });
  expect(icons).toHaveLength(5);
  for (const icon of icons) {
    const response = await page.request.get(icon);
    expect(response.headers()['content-type']).toMatch(/^image\//);
  }
});
