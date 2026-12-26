# ADR-0034: Set dialog, plain reps field, effort slider

- Status: Accepted
- Date: 2026-12-26
- Supersedes: ADR-0015's and ADR-0019's stacked set form on the card and its
  reps and effort wheels. Their line form for reps and weight stands.

## Context

The project owner reviewed the Pizarra release on a phone and against its
mockups: the stacked forms for other field combinations were heavy, the
wheels slow, and several details differed from the design.

## Decision

1. Only a weight load with reps and no effort is typed on the card. Every
   other combination opens the app's one dialog (ADR-0023); it never opens
   unprompted, so an empty entry of that kind shows "Add set".
2. Reps are a text field with a digit keypad. The wheel picker is removed.
3. Effort is a native range control, "not recorded" then 1-5, with a bubble
   and `aria-valuetext` naming the level (ADR-0003's rule stands).
4. A bodyweight load's sign is picked from three choices and the figure typed
   positive: the iPhone decimal keypad has no minus. Stored data is unchanged.
5. A block's title takes a blurred backdrop only while pinned.

## Consequences

- A new entry of a dialog-based exercise needs one tap more before the first
  set than when its form was open already.
- Reps are no longer limited to 100 (the wheel's range), only to 999.
- No stored data or schema change.
