# Implementation Plan: Undo everywhere, a whole spreadsheet and working links

**Spec**: [spec.md](./spec.md) | **Decision**: ADR-0049

No new dependency and no schema change.

## Constitution check

- **II**: deleting and undoing stay immediate; one question fewer.
- **IV**: no stored shape changes; only the one-way spreadsheet gains columns.
- **V**: the pending deletions live in the application layer and write through
  `StoragePort`; screens only show them.

## Changes

| Story | Where |
|---|---|
| 1 | `application/diary/deleted-workouts-store.ts`: pending and failed undos, over `deleteSessionsWithUndo`. Diary and session screens use it; a banner in `AppShell` says a failed undo. |
| 2 | `application/data-transfer/tabular-export.ts`: three columns. |
| 3 | `vite.config.ts`: the build writes `404.html`, a copy of `index.html`, outside the offline cache. |

## Tests

Unit: the store, both screens, the export. End to end: delete and undo in both
browsers; direct links against a server that answers like GitHub Pages.
