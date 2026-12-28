import { expect, test } from '@playwright/test';

// ADR-0033: the dock wraps on a narrow phone, where a pill radius turned it
// into an oval that cut into its content.
for (const width of [320, 390]) {
  test(`the selection dock keeps its content inside a card at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/exercises');
    // Names no seed catalogue holds (the IndexedDB path starts with one), and
    // enough of them for a two-digit count, as in the reported screenshot.
    const names = Array.from({ length: 11 }, (_, i) => `Dock check ${i + 1}`);
    for (const exercise of names) {
      await page.getByRole('button', { name: 'New exercise' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox').first().fill(exercise);
      await dialog.getByRole('button', { name: 'Create exercise' }).click();
      await expect(dialog).toBeHidden();
    }
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    for (const exercise of names) {
      await page.getByRole('button', { name: exercise, exact: true }).click();
    }

    const dock = page.getByRole('toolbar', { name: 'Selected exercises' });
    const radius = await dock.evaluate((el) =>
      parseFloat(getComputedStyle(el).borderTopLeftRadius),
    );
    expect(radius).toBeLessThanOrEqual(24);

    const outer = (await dock.boundingBox())!;
    expect(outer.x).toBeGreaterThanOrEqual(0);
    expect(outer.x + outer.width).toBeLessThanOrEqual(width);
    await expect(dock.getByText('11 exercises selected')).toBeAttached();
    for (const content of [
      dock.getByText('11', { exact: true }),
      dock.getByRole('button', { name: 'Cancel' }),
      dock.getByRole('button', { name: 'Edit' }),
      dock.getByRole('button', { name: 'Delete' }),
    ]) {
      const inner = (await content.boundingBox())!;
      expect(inner.x).toBeGreaterThanOrEqual(outer.x);
      expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
      expect(inner.y).toBeGreaterThanOrEqual(outer.y);
      expect(inner.y + inner.height).toBeLessThanOrEqual(
        outer.y + outer.height,
      );
    }
  });
}
