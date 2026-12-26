# ADR-0035: Say when data isn't saved, and survive bad files

- Status: Accepted
- Date: 2026-12-25

## Context

[Issue #57](https://github.com/adrisons/gym-log-app/issues/57) reproduced
silent data loss and blank screens with the folder storage of ADR-0002: writes
kept only in memory reported as saved, one damaged file hiding the whole
diary, an import retried forever, and parallel writes overwriting each other.
ADR-0029 (reconnect on launch) only covers opening the app.

## Decision

1. **The storage reports its own health.** Its status says whether changes
   are held only in memory and which files can't be read, and it announces
   when that changes. One notice, on every screen, offers the fix.
2. **A workout is celebrated only once it is on disk.** A failed save on the
   logging form shows a message with a retry; it never blocks entering sets.
3. **An unreadable file is skipped, kept and named.** A damaged catalogue
   refuses changes rather than being replaced by an almost empty one. The
   draft and the preferences are copied before being replaced, so logging
   goes on.
4. **One change at a time.** Every folder operation runs under a Web Lock
   shared by all tabs. Merge and delete use the journal that import already
   uses.
5. **A pending change that can never finish is set aside**, renamed next to
   the data. One that can't finish yet (no space, no access, a busy file) is
   shown as if it had, never half done, and blocks later writes until it
   does.
6. **Imports are checked in full before the preview**, up to 50 MB.

## Alternatives considered

- **Store in the browser first and mirror to the folder.** It would remove
  the "only in memory" state, but it reopens ADR-0002. Left to the owner.
- **A queue inside the adapter.** It wouldn't protect two open tabs.
- **Refusing to write without a folder.** It would block logging.

## Consequences

- No schema change and no new dependency.
- The folder may contain `_set-aside-*.json` and `*.kept-*.json` files. The
  app names them on each launch, never reads them, and only "delete
  everything" removes them.
- Writes from two tabs are now coordinated, which ADR-0032 left open.
- An app version older than this one would drop an interrupted merge or
  delete instead of finishing it.
- A damaged version file counts as version 1, so a folder written by a newer
  app whose version file is also damaged would be written to. A copy of that
  file is kept. No newer version exists today; look at this again with the
  next version bump.
- A merge or a delete doesn't reach a damaged workout. Once repaired, it still
  names the removed exercise.
