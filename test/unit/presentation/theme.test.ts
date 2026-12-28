import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme } from '@/presentation/theme';

const tokens = readFileSync('src/presentation/design/tokens.css', 'utf8');
const html = readFileSync('index.html', 'utf8');

/** The canvas of a theme: tokens.css writes both on one line (ADR-0045). */
const [, light, dark] =
  /--color-canvas: var\(--theme-light, (#\w+)\)\s+var\(--theme-dark, (#\w+)\)/.exec(
    tokens,
  )!;
const CANVAS = { light: light!, dark: dark! };
/** The declarations of the block that starts with `selector`. */
const block = (selector: string) =>
  tokens.slice(tokens.indexOf(`\n${selector} {`)).split('\n}')[0]!;

afterEach(() => {
  document.head.innerHTML = '';
  delete document.documentElement.dataset.theme;
  vi.restoreAllMocks();
});

describe('the status bar and native controls follow the theme (spec 019 FR-007)', () => {
  it.each(['light', 'dark'] as const)(
    'gives the status bar the %s canvas, whatever the device prefers',
    (theme) => {
      document.head.innerHTML =
        '<meta name="theme-color" content="a"><meta name="theme-color" content="b">';
      vi.spyOn(window, 'getComputedStyle').mockReturnValue({
        getPropertyValue: () => ` ${CANVAS[theme]}`,
      } as unknown as CSSStyleDeclaration);

      applyTheme(theme);

      const colours = [...document.querySelectorAll('meta')].map(
        (meta) => meta.content,
      );
      expect(colours).toEqual(Array(2).fill(CANVAS[theme]));
    },
  );

  it('keeps the colours of index.html until the stylesheet has loaded', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#fafcfc">';
    applyTheme('dark');
    expect(document.querySelector('meta')!.content).toBe('#fafcfc');
  });

  it('paints first with the colours of the tokens', () => {
    for (const theme of ['light', 'dark'] as const) {
      expect(html).toMatch(
        new RegExp(
          `prefers-color-scheme: ${theme}\\)"\\s+content="${CANVAS[theme]}"`,
        ),
      );
    }
  });

  it('declares the colour scheme of every theme', () => {
    expect(block(':root')).toContain('color-scheme: light;');
    expect(block(":root[data-theme='dark']")).toContain('color-scheme: dark;');
    expect(block(":root[data-theme='light']")).toContain(
      'color-scheme: light;',
    );
  });
});

describe('nothing is asked of another site (spec 019 FR-005)', () => {
  it('names no other origin in the page or its security policy', () => {
    expect(html.replace(/<!--[\s\S]*?-->/g, '')).not.toMatch(/https?:\/\//);
  });
});
