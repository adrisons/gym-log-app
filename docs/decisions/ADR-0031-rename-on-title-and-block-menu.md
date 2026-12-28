# ADR-0031: Rename by tapping the title; block actions only in "⋮"

- Status: Accepted
- Date: 2026-12-25
- Supersedes: the rename popup for blocks (PR #29), ADR-0019's "Rename
  workout" menu item and popup, and the inline block buttons on wider screens.

## Context

The project owner asked to name a session while creating it, to rename
sessions and blocks by tapping their title, with no edit button, and to keep
"Delete block" always inside the block's "⋮" menu.

## Decision

1. **Titles are edited in place** on the new-session screen, the session
   screen and each block. Enter or leaving the field saves, Escape discards,
   a blank name clears it. The title is a button, so the keyboard reaches it.
2. **The "Rename" controls are removed.**
3. **Move up, Move down and Delete block** live only in the block's "⋮" menu,
   at every width. Wider screens had no Move up/down before this.
4. **The logging draft gains an optional `name`**, carried into the Session
   on "Log workout". The draft is not a canonical entity and a draft without
   a name stays valid, so there is no schema version change;
   `Session.name` already exists (ADR-0018). As with the date, a name alone
   does not make a draft worth storing (FR-024).

## Consequences

- While a pending draft awaits recover/discard, the new session's title is
  not editable, so naming the empty form cannot remove the stored draft.
- No new dependency.
