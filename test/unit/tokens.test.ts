import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CELEBRATION_MS, token } from '../../src/presentation/design/tokens';
import type { TokenName } from '../../src/presentation/design/tokens';

// Spec 000 FR-019 / data-model.md §2: every token role listed there must be
// (a) present in the TokenName union (tokens.ts) and (b) declared in
// tokens.css, with a light and a dark value for those that differ by theme.
// Each is declared once, and the theme blocks only choose which of its two
// values applies (ADR-0045).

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

// Typography tokens — docs/design.md §1.2. Unlike color, these have one
// value, whatever the theme.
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

const TOGGLES = ['--theme-light', '--theme-dark'] as const;

/** Every top-level or `@media`-wrapped `:root` rule, with its declarations. */
function rootRules(css: string) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...bare.matchAll(/(:root[^{}]*?)\s*\{([^{}]*)\}/g)].map((rule) => ({
    selector: rule[1] ?? '',
    declarations: [
      ...(rule[2] ?? '').matchAll(
        /(--[a-z0-9-]+):((?:"[^"]*"|[^;"])*)(?:;|$)/g,
      ),
    ].map((found) => ({
      name: found[1] ?? '',
      value: (found[2] ?? '').replace(/\s+/g, ' ').trim(),
    })),
  }));
}

/** The two sides of `var(--theme-light, X) var(--theme-dark, Y)`. */
function themeValues(value: string) {
  const found =
    /^var\( ?--theme-light, (.+?) ?\) var\( ?--theme-dark, (.+?) ?\)$/.exec(
      value,
    );
  return found && { light: found[1] ?? '', dark: found[2] ?? '' };
}

describe('design tokens', () => {
  const css = readFileSync(TOKENS_CSS, 'utf-8');
  const rules = rootRules(css);
  // The last rule is the reduced-transparency override.
  const [base, ...overrides] = rules.slice(0, -1);
  const values = new Map(base?.declarations.map((d) => [d.name, d.value]));

  it.each(ALL_EXPECTED_TOKENS)('%s is declared in :root', (name) => {
    expect(values.has(name)).toBe(true);
  });

  it.each(EXPECTED_COLOR_TOKENS)('%s has a light and a dark value', (name) => {
    expect(themeValues(values.get(name) ?? '')).toBeTruthy();
  });

  it('the theme blocks only flip the two toggles, so no colour is written twice', () => {
    const flips = overrides.map((rule) => ({
      selector: rule.selector,
      set: Object.fromEntries(rule.declarations.map((d) => [d.name, d.value])),
    }));
    const light = { '--theme-light': 'initial', '--theme-dark': '' };
    const dark = { '--theme-light': '', '--theme-dark': 'initial' };
    expect(flips).toEqual([
      { selector: ':root', set: dark },
      { selector: ":root[data-theme='dark']", set: dark },
      { selector: ":root[data-theme='light']", set: light },
    ]);
    expect(Object.fromEntries(TOGGLES.map((t) => [t, values.get(t)]))).toEqual(
      light,
    );
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\) \{\s*:root \{/);
  });

  it('declares no token twice in :root', () => {
    const names = base?.declarations.map((d) => d.name) ?? [];
    expect(names).toEqual([...new Set(names)]);
  });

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
    const luminance = (hex: string) => {
      const [r = 0, g = 0, b = 0] = [1, 3, 5]
        .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const tooFaint = (['light', 'dark'] as const).flatMap((theme) => {
      const hexes = (pattern: RegExp) =>
        [...values]
          .filter(([name]) => pattern.test(name))
          .map(([, value]) => themeValues(value)?.[theme] ?? '');
      const surfaces = hexes(/^--color-(canvas|surface|surface-raised)$/);
      const colors = hexes(/^--color-category-/);
      expect([surfaces.length, colors.length]).toEqual([3, 7]);
      expect([...surfaces, ...colors].join()).toMatch(/^(#[0-9a-f]{6},?){10}$/);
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

  it('tokens.css declares no token outside the expected set', () => {
    const allowed: readonly string[] = [...ALL_EXPECTED_TOKENS, ...TOGGLES];
    const extra = rules
      .flatMap((rule) => rule.declarations.map((d) => d.name))
      .filter((name) => !allowed.includes(name));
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
