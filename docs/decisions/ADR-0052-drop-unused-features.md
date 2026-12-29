# ADR-0052: Drop the search screen, templates, feeling, duration and set kinds

## Status

Accepted. Supersedes D7. Amends ADR-0013 (the set's shape) and ADR-0049 (the
spreadsheet's columns). Implements spec 025.

## Context

A review of what the requirements promise (issue #75) found features nothing
could reach or that add too little: no link led to the search screen, no screen
could write a workout's feeling or duration or mark a set as warm-up or to
failure, and templates were not built. The owner chose to drop them.

## Decision

1. The `/search` screen is removed. Exercises are searched on Exercises and in
   the exercise pickers (FR-7 stays).
2. FR-13 (templates) is removed. Repeating a workout (S2) covers the need.
3. `Session.overallFeeling`, `Session.durationSeconds` and `Set.setKind` leave
   the domain, the screens, import validation and the spreadsheet export.
4. The schema goes from v8 to v9, with nothing to rewrite (as ADR-0039 did):
   stored values are never read again. Older files are still imported.

## Consequences

- A set stored as warm-up (only an import could make one) now counts in
  records, charts, tonnage and reps.
- The upgrade rewrites nothing. A stored feeling or duration stays with its
  workout, unread, and a JSON export may still carry it. A set's old kind goes
  away for all of a workout's sets when that workout is next saved.
- The spreadsheet loses the `setKind`, `sessionFeeling` and
  `sessionDurationSeconds` columns. Columns after `setKind` move one place left,
  so a sheet that refers to them by position needs adjusting.
- An app older than this one refuses a v9 folder or file, as for any new
  version.
- A saved link to `/search` shows "page not found".

## Alternatives considered

- Deleting the stored values in a migration: irreversible, for no gain.
- Deleting warm-up sets: the user's own records.
