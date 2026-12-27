/**
 * Typed accessor for the design tokens declared in `tokens.css`. Keep this
 * union in sync with that file's custom-property names — it is the
 * enumerated set FR-019 ("every token present") is checked against, and
 * `test/unit/tokens.test.ts` verifies both files agree.
 */

export type TokenName =
  | '--color-canvas'
  | '--color-surface'
  | '--color-surface-raised'
  | '--color-foreground'
  | '--color-foreground-muted'
  | '--color-foreground-subtle'
  | '--color-border'
  | '--color-border-strong'
  | '--color-accent'
  | '--color-accent-foreground'
  | '--color-accent-fill'
  | '--color-accent-fill-foreground'
  | '--color-accent-mark'
  | '--color-selected'
  | '--color-selected-foreground'
  | '--color-selected-muted'
  | '--color-highlight'
  | '--color-focus-ring'
  | '--color-danger'
  | '--color-warning'
  | '--color-success'
  | '--color-glass'
  | '--color-glass-strong'
  | '--color-glass-edge'
  | '--color-glass-shine'
  | '--color-glass-shadow'
  | '--color-scrim'
  | '--color-glow-accent'
  | '--color-category-blue'
  | '--color-category-orange'
  | '--color-category-teal'
  | '--color-category-plum'
  | '--color-category-green'
  | '--color-category-violet'
  | '--color-category-none'
  | '--texture-slate'
  | '--radius-sm'
  | '--radius-md'
  | '--radius-lg'
  | '--radius-pill'
  | '--duration-instant'
  | '--duration-short'
  | '--duration-medium'
  | '--duration-celebration'
  | '--easing-standard'
  | '--easing-decelerate'
  | '--easing-accelerate'
  | '--space-1'
  | '--space-2'
  | '--space-3'
  | '--space-4'
  | '--space-5'
  | '--space-6'
  | '--font-ui'
  | '--font-detail'
  | '--font-size-detail'
  | '--font-size-figure'
  | '--font-size-day'
  | '--font-weight-title'
  | '--font-weight-detail'
  | '--letter-spacing-button'
  | '--space-7'
  | '--font-size-caption'
  | '--font-size-secondary'
  | '--font-size-body'
  | '--font-size-card-title'
  | '--font-size-section'
  | '--font-size-title'
  | '--font-size-display'
  | '--line-height-display'
  | '--font-weight-strong'
  | '--font-weight-heading'
  | '--line-height-tight'
  | '--line-height-body'
  | '--space-screen'
  | '--space-card'
  | '--space-section'
  | '--control-height'
  | '--touch-target'
  | '--shadow-card'
  | '--shadow-floating'
  | '--glass-filter'
  | '--glass-shine'
  | '--scrim-filter'
  | '--floating-offset'
  | '--header-height';

/**
 * Returns a `var(--token-name)` reference for use in inline styles or
 * CSS-in-JS. Prefer a CSS class bound to a custom property where possible;
 * this exists for the cases (inline `style` props) where a class isn't.
 */
export function token(name: TokenName): string {
  return `var(${name})`;
}

/**
 * `--duration-celebration`'s value (tokens.css), mirrored here as a plain
 * number for the confetti burst, which is animated from JS. CSS custom
 * properties aren't otherwise readable from JS without a runtime
 * `getComputedStyle` round-trip (unreliable under jsdom) —
 * `test/unit/tokens.test.ts` cross-checks this literal against tokens.css,
 * so the two can't silently drift apart.
 */
export const CELEBRATION_MS = 1000;
