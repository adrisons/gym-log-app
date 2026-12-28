# ADR-0041: One colour per category, bulk edits and a shorter scroll handle

## Status

Accepted. Amends ADR-0024 (how long the handle stays), ADR-0026 (what a
selection offers) and ADR-0039 (how a category is chosen and recoloured).

## Context

The owner found that a category could only be typed, not picked; wanted its
colour to be the same everywhere, with a notice when changing it; and asked to
remove it from an exercise, to delete it, and to edit several exercises at once.
The scroll handle covered the content for too long.

## Decision

1. **A category is picked** from the ones in use, a new one, or none.
2. **Recolouring from an exercise's form** changes the whole category, in the
   same atomic write as the rest of the form. The form says so first. If the
   category became shared after the form opened, so that no notice was shown,
   nothing is saved.
3. **Undo** in a workout takes back such a recolour in the whole category too,
   unless the colour changed again since.
4. **Deleting a category** leaves its exercises without one. It asks for
   confirmation and can't be undone, as deleting exercises.
5. **A bulk edit** covers load type, volume kind, effort check and category,
   each on "No change" until chosen, in one atomic write. It has no undo.
6. **The scroll handle** leaves 0.5 seconds after the last movement.

## Consequences

- No schema change: a category is still the exercises that share its name.
- A category is respelled only in Categories.
- Grabbing the handle needs a quicker finger.
