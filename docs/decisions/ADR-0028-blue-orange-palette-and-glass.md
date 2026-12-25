# ADR-0028: Deep blue and orange palette, glass material

- Status: Accepted
- Date: 2026-12-25
- Supersedes: the accent and highlight hues of ADR-0025.

## Context

The project owner asked for `#0600A6` as the blue, `#FA5900` as the orange,
and a glass effect like the one in the reference screenshots they supplied:
translucent controls with content blurred behind them.

## Decision

1. **Accent** is `#0600A6` and **highlight** is `#FA5900`. `#0600A6` is too
   dark to read as text on the dark canvas, so filled controls get their own
   role (**accent fill**, `#0600A6` with white in both themes) and the dark
   theme's accent text and outlines use a lighter tint of the same blue.
2. **Glass**: translucent surfaces with a light edge. Blur is applied only to
   what floats over content (headers, menus, drawers, dialogs, floating
   actions, scroll handle); cards in a list are translucent without blur,
   which is cheaper and keeps their popovers working.
3. The app header moves inside the scroll region, pinned, so screens pass
   under it.
4. A faint two-colour glow on the canvas, and a dimming, blurring scrim behind
   dialogs.
5. Where the blue block fill can pass under a glass header, that header's
   icons use neutral colours instead of the highlight, to keep 3:1 contrast.
6. With reduced transparency requested, the glass surfaces become solid.

## Consequences

- No schema change and no new dependency.
- The PWA theme colour and the placeholder icons take the new blue.
