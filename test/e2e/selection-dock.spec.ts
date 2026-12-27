import { expect, test } from '@playwright/test';

// ADR-0033: the dock wraps on a narrow phone, where a pill radius turned it
// into an oval that cut into its content.
for (const width of [320, 390]) {
  test(`the selection dock keeps its content inside a card at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/exercises');
    await page.getByRole('button', { name: 'New exercise' }).click();
    const name = page.getByRole('dialog').getByRole('textbox').first();
    await name.fill('Bench press');
    await page.getByRole('button', { name: 'Create exercise' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.getByRole('button', { name: 'Bench press' }).click();

    const dock = page.getByRole('toolbar', { name: 'Selected exercises' });
    const radius = await dock.evaluate((el) =>
      parseFloat(getComputedStyle(el).borderTopLeftRadius),
    );
    expect(radius).toBeLessThanOrEqual(24);

    const outer = (await dock.boundingBox())!;
    expect(outer.x).toBeGreaterThanOrEqual(0);
    expect(outer.x + outer.width).toBeLessThanOrEqual(width);
    for (const name of ['Cancel', 'Delete']) {
      const inner = (await dock.getByRole('button', { name }).boundingBox())!;
      expect(inner.x).toBeGreaterThanOrEqual(outer.x);
      expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
      expect(inner.y + inner.height).toBeLessThanOrEqual(
        outer.y + outer.height,
      );
    }
  });
}
