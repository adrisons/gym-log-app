# ADR-0032: Reuse loaded sessions, load screens on demand and gate the deploy

- Status: Accepted
- Date: 2026-12-25
- Spec: `specs/011-speed-maintainability-delivery/`

## Context

Every screen that needs sessions read all of them from storage again: with a
folder (ADR-0002), one file per session. The first download carried every
screen and the chart library. A push to `main` was published without waiting
for its tests, along with a test-only page.

## Decision

1. **A cache in front of the storage adapter.** `SessionCacheStorage`
   implements `StoragePort` around whichever adapter was chosen, so no screen
   knows it exists. It answers `listSessions` only; opening one session always
   reads storage. It lives in memory and is dropped whenever it might be wrong:
   - after bulk writes, merges, deletions of exercises and failed writes;
   - when a read or another write overlapped a write;
   - when another tab writes (`BroadcastChannel`) or the app returns to the
     foreground or regains focus, since other programs can change the folder;
   - it is not filled while no folder has been chosen, because choosing one can
     reveal sessions already in it.
2. **Screens on demand.** Progression, Insights and Settings are separate
   downloads, fetched when the browser is idle so an open tab keeps them after
   an update. Logging stays in the first download (Principle II).
3. **The diary list completes in steps**, not by scroll position: the scroll
   handle (ADR-0024) needs every row present.
4. **The deploy runs the checks itself** and publishes only if they pass. The
   checks include a limit on the size of the first download.

Alternatives: caching in each screen's store (the invalidation rules would be
repeated in each one), and list virtualisation (breaks the scroll handle and
the browser's own find, and needs a library).

## Consequences

- No schema change and no new dependency. ADR-0002 stands: one port, two
  adapters.
- A folder changed by another program while the app stays in the foreground
  shows after leaving and reopening the app.
- If another tab installs an update in the first seconds of this one, a screen
  not fetched yet can't load. It says so and offers to reload; nothing is lost,
  since the workout in progress is stored.
- A tab tells the others that something changed, nothing more. Writes from two
  tabs are still not coordinated.
- Review history no longer lives in code comments: it is in the pull requests,
  and decisions are in these records.
