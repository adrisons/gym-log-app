# ADR-0031: The "Pizarra" visual identity

- Status: Accepted
- Date: 2026-12-26
- Supersedes: ADR-0025's orange highlight, ADR-0027's bar at the top,
  ADR-0028's blue and orange palette, ADR-0029's button gradients and
  ADR-0030's block panel and light neutrals. Their other decisions stand.

## Context

The project owner asked for a cleaner, more characterful interface and
iterated on mockups until approving the direction called "Pizarra"
(`specs/011-visual-redesign/`).

## Decision

1. One fluorescent yellow accent over a slate-textured blue-black (dark) and
   pale geyser grey (light). In light, yellow never carries text: accent text
   is dark over a yellow marker stroke.
2. Manrope for titles, text and tabular figures; Newsreader Light italic for
   details. The monospaced face is dropped.
3. The texture is an inline SVG filter in the token file, so it needs no
   asset request.
4. Lists are rows divided by hairlines; a block is a title over a hairline,
   with its exercises as cards.
5. A selected row is filled, not ringed. The selection dock sits at the
   bottom, where the floating action was, within thumb reach.
6. Filled buttons are flat and borderless; "Add set" has a yellow outline.

## Consequences

- The yellow outline is faint on white. It is decoration: the button's label
  identifies it. The owner chose this over a dark outline or a tint.
- Red no longer marks Delete in the selection dock; the word and icon do, and
  undo (diary) or confirmation (exercises) still protect the action.
- Fonts still come from Google Fonts. No schema change, no new dependency.
