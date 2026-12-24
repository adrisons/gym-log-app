# ADR-0026: Undo the whole session, explicit select mode, drawers behind the keyboard

- Status: Accepted
- Date: 2026-12-24
- Supersedes: ADR-0020's header Undo (deletes only, 5 seconds) and
  ADR-0009's long-press / tap-the-avatar bulk select.

## Context

The header Undo only reverted a delete, for five seconds, and the session
screen had none. Selecting diary cards started by accident (long press, or a
tap on the day square). On an iPhone, the keyboard's see-through accessory
bar showed the page under a drawer, which looked cut off.

## Decision

1. **Undo** reverts the latest change to the session, one step per tap, with
   no time limit: sets added, edited or deleted; exercises added, moved,
   edited (name or tracked fields) or deleted; blocks added, renamed, moved
   or deleted; the date; the workout name. It sits in the header of the new
   session screen and, left of the "⋮" menu, of the session screen. The
   5-second delete toasts stay.
2. The history lives in memory only. It starts empty when a session is
   opened, and is dropped when exercises are merged or deleted.
3. **Select** is a button under the search field of the diary and of the
   exercises screen. While on, each card is one toggle, ringed when
   selected, and shows no other control.
4. Deleting **sessions** stays undoable for 5 seconds. Deleting
   **exercises** asks for confirmation and can't be undone, like a single
   exercise delete.
5. On phones a **drawer** always reaches the bottom of the screen, behind
   the keyboard, keeps its content above it, and may grow almost to the top.

## Consequences

- One history module serves both screens; one selection module serves both
  lists.
- No schema change and no new dependency.
