# ADR-0018: A Session gains an optional `name` (schema v5 → v6)

## Status

Accepted.

## Context

The session detail screen's header is to offer "Rename workout" (see
ADR-0019). A `Session` (`docs/requirements.md` §3.1) had no name: only a
date-time, blocks, notes, an optional overall feeling and an optional
duration. Renaming a workout therefore needs somewhere to store the name —
a change to a canonical persisted entity. Per `docs/requirements.md` §6
("any change to the persisted schema bumps the version and ships with its
ADR and a tested migration") and constitution Principle III ("being
additive does not exempt it"), that needs a version bump and this ADR. The
project owner confirmed the approach (adding the field, rather than
deferring rename or repurposing block names) when asked.

## Decision

1. **Domain.** `Session` gains `name?: string`. Absent means "unnamed" —
   the UI then falls back to the session's date-time as before. A blank or
   whitespace-only name is never stored: it is trimmed, and an empty result
   removes the field (`withSessionName`, `application/diary/session-editing.ts`).
   The rename field caps input at 60 characters (a UI limit, not a domain
   invariant, like a block's name).
2. **Schema version bump, v5 → v6.** `CURRENT_SCHEMA_VERSION`
   (`src/application/schema-migration.ts`) becomes `6`. No data rewrite:
   a stored Session without `name` is itself valid v6 data, the same
   "additive optional field needs no backfill" reasoning ADR-0008's v2 → v3
   step used. Both real adapters' `#checkSchema` comments record this; the
   version is still written on the next migrate, and a device on an older
   build now refuses (rather than partially reads) a v6 store, as §6
   requires.
3. **Export/import.** The export file carries `name` as part of each
   session as-is. `import-validation.ts` accepts a session with or without
   `name` and rejects one whose `name` is not a string; a pre-v6 file (no
   `name`) imports and migrates as before.
4. **Editing.** `EditableSession` carries `name` through
   `sessionToEditable`/`editableToSession`. Renaming is a local edit on the
   session detail screen and persists on "Save session" (ADR-0017).

## Consequences

- `docs/requirements.md` §3.1's Session bullet lists the optional name.
- `specs/002-domain-and-ports/data-model.md`'s `Session` gains `name?`.
- Only the session detail screen's title shows the name for now; the diary
  list's rows are unchanged (a possible follow-up, not part of this change).
- No new test fixture is needed for old data: absence of `name` is the
  legacy shape, covered by every existing session fixture.
