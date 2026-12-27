import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CELEBRATION_MS, token } from '../../src/presentation/design/tokens';
import type { TokenName } from '../../src/presentation/design/tokens';

// Spec 000 FR-019 / data-model.md §2: every token role listed there must be
// (a) present in the TokenName union (tokens.ts) and (b) declared in both a
// light and a dark selector in tokens.css. A token present with a
// provisional value is fine; a token *missing* is the failure this guards.

const TOKENS_CSS = resolve(
  __dirname,
  '../../src/presentation/design/tokens.css',
);

// The full expected set, mirroring data-model.md §2 exactly. `as const`
// gives each entry a literal type (not widened to `string`) so the
// compile-time equality assertion against TokenName below is meaningful.
const EXPECTED_COLOR_TOKENS = [
  '--color-canvas',
  '--color-surface',
  '--color-surface-raised',
  '--color-foreground',
  '--color-foreground-muted',
  '--color-foreground-subtle',
  '--color-border',
  '--color-border-strong',
  '--color-accent',
  '--color-accent-foreground',
  '--color-accent-fill',
  '--color-accent-fill-foreground',
  '--color-accent-mark',
  '--color-selected',
  '--color-selected-foreground',
  '--color-selected-muted',
  '--color-highlight',
  '--color-focus-ring',
  '--color-danger',
  '--color-warning',
  '--color-success',
  '--color-glass',
  '--color-glass-strong',
  '--color-glass-edge',
  '--color-glass-shine',
  '--color-glass-shadow',
  '--color-scrim',
  '--color-glow-accent',
  '--color-category-blue',
  '--color-category-orange',
  '--color-category-teal',
  '--color-category-plum',
  '--color-category-green',
  '--color-category-violet',
  '--color-category-none',
  // Not a colour, but it differs by theme like one (ADR-0033).
  '--texture-slate',
] as const;

const EXPECTED_NON_COLOR_TOKENS = [
  '--radius-sm',
  '--radius-md',
  '--radius-lg',
  '--radius-pill',
  '--duration-instant',
  '--duration-short',
  '--duration-medium',
  '--duration-celebration',
  '--easing-standard',
  '--easing-decelerate',
  '--easing-accelerate',
  '--space-1',
  '--space-2',
  '--space-3',
  '--space-4',
  '--space-5',
  '--space-6',
  '--space-7',
] as const;

// Typography tokens — docs/design.md §1.2. Unlike color, these don't vary
// by theme, so they're expected in the light :root block only, never
// duplicated into the dark/light-override blocks below.
const EXPECTED_TYPE_TOKENS = [
  '--font-ui',
  '--font-detail',
  '--font-size-detail',
  '--font-size-figure',
  '--font-size-day',
  '--font-weight-title',
  '--font-weight-detail',
  '--letter-spacing-button',
  '--font-size-caption',
  '--font-size-secondary',
  '--font-size-body',
  '--font-size-card-title',
  '--font-size-section',
  '--font-size-title',
  '--font-size-display',
  '--line-height-display',
  '--font-weight-strong',
  '--font-weight-heading',
  '--line-height-tight',
  '--line-height-body',
  '--space-screen',
  '--space-card',
  '--space-section',
  '--control-height',
  '--touch-target',
  '--shadow-card',
  '--shadow-floating',
  '--glass-filter',
  '--glass-shine',
  '--scrim-filter',
  '--floating-offset',
  '--header-height',
] as const;

const ALL_EXPECTED_TOKENS: readonly string[] = [
  ...EXPECTED_COLOR_TOKENS,
  ...EXPECTED_NON_COLOR_TOKENS,
  ...EXPECTED_TYPE_TOKENS,
];

/** The literal union of every name in the fixture above, for the
 * compile-time equality assertion against TokenName. */
type ExpectedTokenName =
  | (typeof EXPECTED_COLOR_TOKENS)[number]
  | (typeof EXPECTED_NON_COLOR_TOKENS)[number]
  | (typeof EXPECTED_TYPE_TOKENS)[number];

/**
 * Compile-time bidirectional type equality: true only if A and B have
 * exactly the same members (neither is a strict subset of the other).
 * Standard distributive-conditional trick — see
 * https://github.com/Microsoft/TypeScript/issues/27024#issuecomment-421529650.
 */
type TypesAreEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

// If TokenName and ExpectedTokenName ever diverge (a token added to one but
// not the other), this line fails to typecheck — `npm run typecheck` is
// part of the mandatory CI gate, so a mismatch cannot land unnoticed even
// though this line makes no runtime assertion by itself.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _tokenNameMatchesFixture: TypesAreEqual<TokenName, ExpectedTokenName> =
  true;

/**
 * Splits tokens.css into its selector blocks (`:root { ... }`,
 * `@media (prefers-color-scheme: dark) { :root { ... } }`,
 * `:root[data-theme="dark"] { ... }`) and returns the set of custom
 * property names declared inside each top-level `:root`-ish block.
 */
function parseSelectorBlocks(
  css: string,
): { selector: string; names: Set<string> }[] {
  const blocks: { selector: string; names: Set<string> }[] = [];
  // Match `:root ... { ... }` and `@media (...) { :root { ... } }` blocks by
  // finding each `:root` occurrence and its immediately following brace body
  // (nested one level for the @media case).
  const rootRegex = /:root(\[data-theme=['"](\w+)['"]\])?\s*\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = rootRegex.exec(css)) !== null) {
    const themeAttr = match[2];
    const selector = themeAttr ? `:root[data-theme="${themeAttr}"]` : ':root';
    const body = match[3] ?? '';
    const names = new Set(
      [...body.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1] as string),
    );
    blocks.push({ selector, names });
  }

  // The dark-media block wraps its own `:root { ... }` — capture it
  // separately so it's distinguishable from the plain light :root.
  const darkMediaMatch = css.match(
    /@media \(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^{}]*)\}\s*\}/,
  );
  if (darkMediaMatch) {
    const body = darkMediaMatch[1] ?? '';
    const names = new Set(
      [...body.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1] as string),
    );
    blocks.push({
      selector: '@media (prefers-color-scheme: dark) :root',
      names,
    });
  }

  return blocks;
}

describe('design tokens', () => {
  const css = readFileSync(TOKENS_CSS, 'utf-8');
  const blocks = parseSelectorBlocks(css);

  const lightBlock = blocks.find((b) => b.selector === ':root');
  const darkMediaBlock = blocks.find(
    (b) => b.selector === '@media (prefers-color-scheme: dark) :root',
  );
  const darkOverrideBlock = blocks.find(
    (b) => b.selector === ':root[data-theme="dark"]',
  );

  it('finds a light (:root), a dark-media, and a dark-override block', () => {
    expect(lightBlock).toBeDefined();
    expect(darkMediaBlock).toBeDefined();
    expect(darkOverrideBlock).toBeDefined();
  });

  it.each(ALL_EXPECTED_TOKENS)(
    '%s is declared in the light :root block',
    (name) => {
      expect(lightBlock?.names.has(name)).toBe(true);
    },
  );

  it.each(EXPECTED_COLOR_TOKENS)(
    '%s is declared under @media (prefers-color-scheme: dark)',
    (name) => {
      expect(darkMediaBlock?.names.has(name)).toBe(true);
    },
  );

  it.each(EXPECTED_COLOR_TOKENS)(
    '%s is declared under :root[data-theme="dark"]',
    (name) => {
      expect(darkOverrideBlock?.names.has(name)).toBe(true);
    },
  );

  it('TokenName (tokens.ts) matches the full expected set exactly', () => {
    // The real compile-time check is _tokenNameMatchesFixture above (fails
    // typecheck on any divergence, in either direction). This is the
    // runtime companion: every literal fixture value is passed to token()
    // typed as ExpectedTokenName — if TokenName were missing one, this
    // wouldn't compile — and the var() shape is verified for each.
    for (const name of [
      ...EXPECTED_COLOR_TOKENS,
      ...EXPECTED_NON_COLOR_TOKENS,
    ] satisfies readonly ExpectedTokenName[]) {
      expect(token(name)).toBe(`var(${name})`);
    }
  });

  it('every category colour stands out 3:1 from every surface (spec 016 SC-003)', () => {
    const themes = [...css.matchAll(/:root[^{}]*\{([^{}]*)\}/g)]
      .map((match) => match[1] ?? '')
      .filter((body) => body.includes('--color-category-blue'));
    expect(themes).toHaveLength(4);
    const luminance = (hex: string) => {
      const [r = 0, g = 0, b = 0] = [1, 3, 5]
        .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const tooFaint = themes.flatMap((body) => {
      const hexes = (pattern: string) =>
        [...body.matchAll(new RegExp(`${pattern}: (#[0-9a-f]{6})`, 'g'))].map(
          (match) => match[1] ?? '',
        );
      const surfaces = hexes('--color-(?:canvas|surface|surface-raised)');
      const colors = hexes('--color-category-[a-z]+');
      expect([surfaces.length, colors.length]).toEqual([3, 7]);
      return colors.flatMap((color) =>
        surfaces
          .filter((surface) => {
            const [a, b] = [luminance(color), luminance(surface)];
            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 3;
          })
          .map((surface) => `${color} on ${surface}`),
      );
    });
    expect(tooFaint).toEqual([]);
  });

  it('tokens.css declares no token outside the expected set (light block)', () => {
    const extra = [...(lightBlock?.names ?? [])].filter(
      (n) => !ALL_EXPECTED_TOKENS.includes(n),
    );
    expect(extra).toEqual([]);
  });

  it("CELEBRATION_MS (tokens.ts) matches --duration-celebration's own value in tokens.css", () => {
    // The confetti burst can't read a CSS custom property from JS without
    // an unreliable-under-jsdom getComputedStyle round-trip, so it mirrors
    // this value as a plain number instead — this is what stops that
    // mirror from silently drifting the moment either declaration is
    // retuned (Copilot review, PR #24).
    const match = /--duration-celebration:\s*([\d.]+)ms/.exec(css);
    expect(match).not.toBeNull();
    expect(Number(match?.[1])).toBe(CELEBRATION_MS);
  });
});
