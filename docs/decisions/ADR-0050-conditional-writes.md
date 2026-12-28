# ADR-0050: A write says what it expects to replace

## Status

Accepted. Extends ADR-0002 (the storage port). Implements spec 023.

## Context

Every window of the app writes the same storage, and each write replaced
whatever was there (issue #75, item 13).

## Decision

1. `saveSession`, `saveDraft` and `discardDraft` take, optionally, what the
   caller expects to find. The adapter compares it with what is stored in the
   same atomic write and rejects with a `conflict` error, writing nothing.
2. A workout is compared by content, a draft by its identifier and
   `lastEditedAt`. Neither needs a new stored field.
3. `logDraft` saves a workout and removes its draft in one write.
4. The user chooses a whole version; nothing is merged.
5. Undoing a deletion (ADR-0049) writes back what was stored when it was
   deleted, expecting nothing there: what another window did since stays.

## Alternatives considered

- Telling windows about each other's writes (`BroadcastChannel`, storage
  events): a message can arrive after the write it should have stopped.
- A version number on `Session`: a schema change and a migration to get what
  comparing the content already gives.
- One window at a time (a lock): blocks the second window, and a background tab
  would keep the app unusable.

## Consequences

- No schema change.
- A tab still running an older version writes without checking.
- In a data folder, the check holds between windows (they share a lock), not
  against another program or device changing the files at the same instant.
