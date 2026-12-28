# ADR-0046: Accessible names and focus, own typefaces, kept data and an icon

## Status

Accepted. Amends ADR-0033 (where the typefaces come from). Lifts spec 012's
non-goal of serving them from the app.

## Context

Issue #75, items 6 to 8: screen changes went unannounced, some controls were
under the 44 px target, the typefaces came from Google and were missing
offline, the browser was never asked to keep the data, dark mode left the
status bar and native controls light, and the icons were placeholders.

## Decision

1. **Each screen names the page**, and focus moves to its heading on arrival,
   unless the screen focused one of its own controls.
2. **The app menu is a navigation list**, not an ARIA `menu`, which would
   promise arrow keys.
3. **Manrope and Newsreader are served by the app**, from the
   `@fontsource-variable` packages, and precached. The security policy names no
   other origin.
4. **The browser is asked to keep the data** when the user saves a workout or
   confirms an import, never at launch: requirements §7.5 keeps storage
   permissions inside a user gesture. Settings shows the answer for data in the
   browser's storage. The question goes through `StorageDurabilityPort`.
5. **`theme-color` and `color-scheme` follow the theme** in use; the status bar
   colour is read from the token, trimmed of the spaces ADR-0045 leaves.
   `color-scheme` is set next to the toggles of ADR-0045; `light-dark()` is
   still not adopted, as the slate texture needs the toggles anyway.
6. **The icon** is drawn in `public/icon.svg`; `scripts/render-icons.mjs` makes
   the PNGs.
7. **axe runs in the end-to-end tests** (`@axe-core/playwright`).

## Consequences

- No stored field or schema change.
- The first download may be 170 kB, up from 165: the `@font-face` rules that
  Google's stylesheet held are now counted. The font files themselves are
  fetched as characters need them, and add to the offline cache.
- A browser may show its own question after a save (Firefox does).
- Updating a typeface is now a dependency update.
- A screen-reader pass on real phones is still to be done by hand.
