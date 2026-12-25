# ADR-0030: One panel per block, cooler light theme

- Status: Accepted
- Date: 2026-12-25
- Supersedes: ADR-0029's separate glass block titles and ADR-0011's
  full-bleed square block.

## Context

After ADR-0029 the project owner reported that a block's title, drawn as a
card like the exercises under it, no longer showed which exercises belonged
to it, and that the light theme looked poor.

## Decision

1. **One panel per block** (`--color-block-surface`, a soft blue tint) holds
   the title and the exercise cards. The title has no border or box of its
   own; it keeps the panel's fill so it can stay pinned. The panel reaches
   into the screen's margin so the cards stay wide.
2. **Light neutrals** are tinted towards the blue instead of warm, and the
   canvas glows are fainter, so the peach and grey haze is gone.
3. **Cards** carry a soft shadow (`--shadow-card`) to stand off the canvas.

## Consequences

- The dark theme changes only by the block panel.
- The browser theme colour and manifest background follow the new canvas.
- No schema change and no new dependency.
