import { expect, test } from '@playwright/test';

// ADR-0025: nothing behind an open drawer scrolls. jsdom applies no CSS, so
// only a real browser can tell.

test.use({ viewport: { width: 390, height: 500 } });

test('the screen behind a drawer does not scroll until it closes', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Log session' }).click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByPlaceholder('Search or create an exercise').fill('Cable Fly');
  await page.getByText('Create "Cable Fly"').click();
  await page.getByRole('button', { name: 'Cable Fly actions' }).click();

  const content = page.locator('.app-shell__content');
  const scrollTop = () => content.evaluate((node) => node.scrollTop);
  await expect(content).toHaveCSS('overflow-y', 'hidden');
  const before = await scrollTop();

  // Over the backdrop, above the drawer.
  await page.mouse.move(195, 20);
  await page.mouse.wheel(0, 300);
  // Two frames, so a scroll that was going to happen has happened.
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
  expect(await scrollTop()).toBe(before);

  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cancel' })
    .click();
  await expect(content).toHaveCSS('overflow-y', 'auto');
});

// ADR-0029: a shadow spread around the drawer used to fill its corners in.
test('an open drawer has rounded top corners with nothing behind them', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Log session' }).click();
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByPlaceholder('Search or create an exercise').fill('Cable Fly');
  await page.getByText('Create "Cable Fly"').click();
  await page.getByRole('button', { name: 'Cable Fly actions' }).click();

  const drawer = page.getByRole('dialog');
  await expect(drawer).toHaveCSS('border-top-left-radius', '22px');
  await expect(drawer).toHaveCSS('border-top-right-radius', '22px');
  // Only the lit inner edge: no outer shadow.
  await expect(drawer).toHaveCSS(
    'box-shadow',
    /^[^)]*\) 0px 1px 0px 0px inset$/,
  );
});
