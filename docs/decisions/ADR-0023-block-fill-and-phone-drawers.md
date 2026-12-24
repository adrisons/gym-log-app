# ADR-0023: Blue block fill, drawers on phones, one edit icon

## Status

Accepted.

## Context

Asked by the project owner after using the app on a phone: exercise areas
did not stand out inside a block; centred popups and small "⋮" popovers are
awkward to reach and read one-handed; "Edit exercise" used a sliders glyph
where editing elsewhere uses a pencil.

## Decision

1. **Block contents** sit on a filled blue (`--color-block-surface`),
   replacing ADR-0022's accent frame, so each exercise card reads as its own
   area. The block's name, on the canvas, takes the accent.
2. **Its own role, not the accent.** The light theme uses the accent hue;
   the dark theme a deeper blue, since the light accent as a large fill
   would glare. Text never sits directly on the fill, only on surfaces
   inside it.

   | Pair | Light | Dark |
   |---|---|---|
   | Block name on canvas | 4.95:1 | 7.2:1 |
   | Card against block fill | 5.17:1 | 1.79:1 (plus hue) |

3. **Phones** (narrower than 600px, or a short touch screen): every dialog
   and "⋮" menu opens as a drawer from the bottom edge. Wider screens keep
   the centred dialog and the popover. The app's navigation menu is
   unchanged.
4. **Every dialog has a visible title** (e.g. "Edit exercise"), on both.
5. **Editing** is shown by the pencil icon.

## Consequences

- One `Modal` component owns backdrop, title, Escape, focus trapping and
  focus return for all dialogs.
- `docs/requirements.md` (D27) and `docs/design.md` are amended.
- No schema change and no new dependency. The drawer closes by backdrop,
  Escape or its own button; there is no swipe gesture.
