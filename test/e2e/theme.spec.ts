import { expect, test } from '@playwright/test';

// tokens.css writes each colour once, and the theme blocks choose between its
// two values (ADR-0045). Only a real browser, on the built stylesheet, can
// tell that the choice works: jsdom does not resolve custom properties.

const LIGHT = {
  '--color-canvas': 'rgb(250, 252, 252)',
  '--color-foreground': 'rgb(20, 20, 20)',
  '--color-accent': 'rgb(20, 20, 20)',
  '--color-accent-mark': 'rgb(220, 255, 0)',
  '--color-glass': 'rgba(255, 255, 255, 0.86)',
  '--color-category-blue': 'rgb(9, 74, 197)',
  opacity: '0.02',
};

const DARK: typeof LIGHT = {
  '--color-canvas': 'rgb(10, 12, 18)',
  '--color-foreground': 'rgb(255, 255, 255)',
  '--color-accent': 'rgb(220, 255, 0)',
  '--color-accent-mark': 'rgba(0, 0, 0, 0)',
  '--color-glass': 'rgba(26, 30, 40, 0.72)',
  '--color-category-blue': 'rgb(30, 106, 197)',
  opacity: '0.13',
};

const CASES = [
  { system: 'light', chosen: undefined, expected: LIGHT },
  { system: 'light', chosen: 'light', expected: LIGHT },
  { system: 'light', chosen: 'dark', expected: DARK },
  { system: 'dark', chosen: undefined, expected: DARK },
  { system: 'dark', chosen: 'dark', expected: DARK },
  { system: 'dark', chosen: 'light', expected: LIGHT },
] as const;

for (const { system, chosen, expected } of CASES) {
  test(`${system} system, ${chosen ?? 'no'} choice`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: system });
    await page.goto('/');

    const actual = await page.evaluate(
      ({ theme, names }) => {
        const root = document.documentElement;
        if (theme) root.setAttribute('data-theme', theme);
        const probe = document.body.appendChild(document.createElement('div'));
        const colours = names.map((name) => {
          probe.style.color = `var(${name})`;
          return [name, getComputedStyle(probe).color];
        });
        probe.style.backgroundImage = 'var(--texture-slate)';
        const texture = getComputedStyle(probe).backgroundImage;
        return {
          ...Object.fromEntries(colours),
          opacity: /opacity='([\d.]+)'/.exec(texture)?.[1],
        };
      },
      {
        theme: chosen,
        names: Object.keys(expected).filter((key) => key !== 'opacity'),
      },
    );

    expect(actual).toEqual(expected);
  });
}
