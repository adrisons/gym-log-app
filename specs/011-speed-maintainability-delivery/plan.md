# Implementation Plan: Speed, Shared Editing Logic and Safer Delivery

**Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

No new library, no schema change, no new port method. Decisions with lasting
effect are in [ADR-0032](../../docs/decisions/ADR-0032-loaded-sessions-cache-and-gated-deploy.md).

## Constitution Check

- **I. Data ownership**: the session copy is in memory and rebuildable. PASS.
- **II. Logging path**: the logging screen stays in the first download; writes go straight to storage. PASS.
- **IV/V. Ports and layering**: the cache implements `StoragePort` around the chosen adapter and is wired only in `main.tsx`. PASS.
- **Escalation**: no storage layout, format or technology change. PASS.

## Design

### Speed (US1)

| What | Where |
|---|---|
| Lazy routes, fetched when idle | `presentation/lazy-screens.tsx`, used by `main.tsx` |
| Message when a screen can't load | `presentation/lazy-screen-boundary.tsx` |
| Reused sessions | `infrastructure/session-cache-storage.ts` |
| Growing list | `presentation/design/use-growing-count.ts` |
| Deferred search, memoised rows | `diary-screen.tsx`, `diary-session-list.tsx` |
| Match each exercise name once per query | `application/diary/diary-search.ts` |
| Read session files several at a time | folder adapter |

The list grows in steps rather than by scroll position: the scroll handle
(ADR-0024) needs every row in the document to reach and name it.

### Delivery (US2)

- `ci.yml` becomes callable and no longer runs on push to `main`; `deploy.yml` calls it, and the build and deploy jobs need it. One run of the checks per push.
- The storage test page is a build input only with `STORAGE_HARNESS=true`, which `playwright.config.ts` sets. The GitHub Pages e2e test asserts it is absent.
- `scripts/check-bundle-size.mjs` reads the built `index.html` and adds up the gzip size of the files it loads.
- `npm audit fix` within current ranges. `@playwright/test` stays put: it must match the CI image and is bumped by hand, so Dependabot ignores it.

### Shared editing (US3)

- `draft.ts` operations become generic over anything with `blocks`, so the session screen uses them directly.
- `SessionBlocks` renders blocks, exercises and sets for both screens.
- `useSessionEdits` holds the session screen's edits and undo history.
- `application/logging/exercise-references.ts` repoints and prunes an exercise in sessions and drafts, for the store and the three adapters.
- `file-system/`: `json-files.ts`, `migrations.ts`, `bulk-write.ts`.

## Testing

Unit tests for each new module; the storage contract suite also runs with the
cache in front; e2e for lazy loading and the published output. Before/after
timings with 1,000 sessions are recorded in the pull request.
