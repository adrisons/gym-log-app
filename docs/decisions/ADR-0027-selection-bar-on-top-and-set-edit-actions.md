# ADR-0027: Selection bar on top, one pair of actions while editing a set

- Status: Accepted
- Date: 2026-12-24
- Supersedes: ADR-0026's floating selection bar.

## Context

The selection bar floated at the bottom in an inverted colour with its own
smaller buttons, unlike the rest of the app. While editing a set, the set's
Save/Cancel and the session's Save/Discard were on screen together.

## Decision

1. The **selection bar** takes the "Select" button's place and stays pinned
   to the top until selection ends. It uses the shared card look and the
   shared buttons; Cancel is the way out.
2. On the session screen, **"Save session" and "Discard changes"** are hidden
   while any logged set is open for editing. Adding a new set doesn't hide
   them: an exercise with no sets opens that form by itself.

## Consequences

- No schema change and no new dependency.
