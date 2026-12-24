# ADR-0022: Diary dates, framed and pinned blocks, one floating-action placement

## Status

Accepted.

## Context

Changes asked by the project owner after using the app on a phone: the
diary's "2026-12" headings and repeated card dates took space and read as
data; the unlabelled movement patterns on a card ("hinge, isolation") were
not understood; in a long session it was unclear which block an exercise
belonged to; floating buttons sat too close to the bottom edge and could
cover content.

## Decision

1. **Diary dates.** Month headings read "December 2026", centred between
   two rules. A card's square shows the day of the month (it replaces the
   dumbbell icon and still selects the row), and the date is no longer
   repeated in the card; assistive tech still hears it.
2. **Kind of work** (FR-6) stays, labelled: "Movement: hip hinge,
   isolation".
3. **A session without a name** is titled with its date in the diary's form
   ("23 Dec 2026"), not "Session — …".
4. **Blocks.** The block's title stays pinned under the header while its own
   contents scroll, and its contents (not the title) sit in an accent frame.
   The footer button reads "Add exercise to block". This is a new use of the
   accent role, beyond primary actions and current selection.
5. **Floating controls** share one bottom offset (`--floating-offset`: 48px
   plus the device's safe-area inset), above the 34pt home-indicator strip.
6. **"New exercise"** floats like "Log session".
7. **End of list.** The diary and the catalogue close with one friendly,
   training-related line that also reserves the floating button's room. A
   bounded exception to design.md §1.1's "never editorializing", like the
   save toast.

## Consequences

- `docs/requirements.md` (D26) and `docs/design.md` are amended.
- Where this differs from ADR-0020 (a card with a name shows the date
  beneath it), this ADR applies.
- No schema change and no new dependency.
