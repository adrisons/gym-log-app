# ADR-0045: Each theme colour is written once, chosen by two toggles

- Status: Accepted
- Date: 2026-12-28
- Related: ADR-0033 (the palette), issue #75 item 11

## Context

`tokens.css` wrote every colour twice per theme: the light ones in `:root` and
in `:root[data-theme='light']`, the dark ones in the `prefers-color-scheme`
block and in `:root[data-theme='dark']`. A CSS selector and a media query
cannot share one rule, so nothing stopped a pair from drifting apart.

## Decision

Each themed token is declared once, in `:root`, with both values:

```css
--color-canvas: var(--theme-light, #fafcfc) var(--theme-dark, #0a0c12);
```

`--theme-light` and `--theme-dark` are the only things a theme block sets. The
one set to `initial` makes its `var()` take the value written there; the empty
one substitutes nothing. A new token therefore takes one declaration.

## Alternatives rejected

- **`light-dark()`** needs Safari 17.5 and a `color-scheme` declaration, which
  also restyles the browser's own controls. That is a visible change, raised
  separately (issue #75 item 8). It only takes colours, so `--texture-slate`
  would still need its own rule. Worth revisiting with item 8.
- **A preprocessor mixin** adds a dependency for one file.

## Consequences

The rendered values are unchanged. A custom property read from script now
carries surrounding spaces; nothing reads one today.
