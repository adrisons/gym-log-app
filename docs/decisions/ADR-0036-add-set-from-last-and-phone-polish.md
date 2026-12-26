# ADR-0036: "Add set" starts from the last set, and phone polish

- Status: Accepted
- Date: 2026-12-26
- Supersedes: ADR-0019's "Duplicate last set" button. Amends ADR-0033's
  light palette.

## Context

The project owner reviewed the app on a phone. "Duplicate last set" did not
convince them, "Add set" opened empty on the session screen, and several
details made it harder to read or to tap.

## Decision

1. "Add set" opens pre-filled with the entry's last set (load with its unit,
   and volume; never effort) on both session screens. Nothing is recorded
   until confirmed. "Duplicate last set" is removed.
2. Editing a set on the line focuses the field whose value was tapped.
3. The block's and exercises' "⋮" take the accent, every "⋮" has heavier
   dots, and they share one column.
4. The light ground is nearly white, with a fainter texture and glow.
5. A selectable row keeps its spacing outside selection, and its fill changes
   at once, so nothing jumps or shows square corners.
6. The free-text load kind is shown as "Other" and its field as "Setting".

## Consequences

- Repeating a set takes two taps ("Add set", confirm) instead of one.
- On light, the accent is dark ink, so the dots stand out by weight there.
- No stored data or schema change: the load kind is still `freeText`.
