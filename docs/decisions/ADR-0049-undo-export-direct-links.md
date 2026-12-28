# ADR-0049: One undo for every deleted workout, and a page for every address

## Status

Accepted. Amends ADR-0019 (deleting from the workout's screen). Implements
spec 022.

## Context

Issue #75: the diary could undo a deletion, the workout's own screen couldn't;
and GitHub Pages has no file at a screen's address.

## Decision

1. **The pending deletions live in the application layer**, not in the diary,
   so either screen can delete and the offer outlives leaving. Actions that
   rewrite stored data withdraw it.
2. **Deleting asks nothing unless there are unsaved edits.** Undo writes back
   what is stored; saving edits through it would save what was never chosen.
3. **The offers are pinned above the diary's floating action**, or a long diary
   hides them.
4. **The build writes `404.html`, a copy of `index.html`.**

## Alternatives considered

- Passing the deleted workout to the diary in the navigation state: a function
  to undo with can't be stored there, and leaving the diary would lose it.
- Keeping the question as well as the undo: two safeguards for one tap.
- Hash addresses: would change every address, and break saved ones.

## Consequences

- A direct link is answered with status 404 although the app opens.
