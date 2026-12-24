# ADR-0025: Orange highlight, locked background behind drawers, and confetti on save

## Status

Accepted (requested by the project owner).

## Context

The block fill from ADR-0023 stopped short of the screen's edges with rounded
corners. The interface had one chromatic colour, so menus and buttons did not
stand out. The screen behind an open drawer could still be scrolled. The
"Session saved" toast was a weak acknowledgement of finishing a workout.

## Decision

1. **Block contents** span the full screen width with straight edges.
2. **Highlight**, a new colour role: an orange complementing the accent blue
   (`--color-highlight`). It outlines buttons, colours the "⋮" dots and draws
   the diary's month rules. Filled, danger, quiet and disabled buttons keep
   their own borders. It is not a status colour and never codes a number.

   | Highlight against | Light | Dark |
   |---|---|---|
   | Canvas | 3.3:1 | 9.1:1 |

3. **Behind a drawer** nothing scrolls; only the drawer is usable.
4. **Logging a workout** shoots confetti from the "Log workout" button over
   the whole screen; it falls and is gone within one second. It replaces the
   toast. The words "Session saved" are still announced to assistive tech,
   and with reduced motion they are shown instead of the confetti.

## Consequences

- `docs/requirements.md` (D29) and `docs/design.md` are amended.
- `--duration-reward` becomes `--duration-celebration` (1000ms).
- No schema change and no new dependency.
