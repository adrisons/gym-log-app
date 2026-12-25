# ADR-0029: Glass session screen, soft drawer backdrop, subtle gradients

- Status: Accepted
- Date: 2026-12-25
- Supersedes: the blue block fill of ADR-0023 and ADR-0025, the full-bleed
  block of ADR-0011, and ADR-0028's heavy dialog scrim and translucent
  floating actions.

## Context

After using ADR-0028's glass on a phone, the project owner reported that
drawers showed square corners, that the page behind an open drawer went
nearly black, and that the session screen, with its solid blue slabs and
opaque cards, did not match the diary.

## Decision

1. **Session screens follow the diary.** The blue block fill and its colour
   role are gone. Exercise cards are glass with the diary cards' radius and
   margins; each block's name is a rounded glass bar with a trace of blue,
   still pinned while its block scrolls.
2. **Drawers** have rounded top corners. The strip that covers the area under
   a keyboard's accessory bar is now separate from the drawer's shadow, which
   used to fill the corners in.
3. **The page behind a dialog** is only slightly blurred and dimmed, so it
   stays recognisable.
4. **Gradients** are subtle and carry no meaning: filled blue actions are lit
   from the top left, outlined buttons take a trace of the highlight.
5. **Floating primary actions are opaque**, so rows passing under them don't
   show through the label.

## Consequences

- Exercise cards are 16px narrower than with the full-bleed block.
- No schema change and no new dependency.
