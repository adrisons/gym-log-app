# ADR-0044: Ask to reconnect the data folder on launch

_Numbered ADR-0029 until another record was found to use that number
too; older commits and pull requests still call it that._

- Status: Accepted
- Date: 2026-12-25

## Context

With the File System Access adapter (ADR-0002), Chrome remembers the chosen
folder across visits but not necessarily the permission to open it, and only
grants it again from a user gesture. The app loaded regardless: every read
failed, the console filled with `permission-lost` errors, and the way to fix
it (spec 009 FR-017) sat in Settings.

## Decision

The app checks the folder permission before loading any data. When it needs
reconfirming, a single screen with a "Reconnect folder" button stands in for
the app until access is granted. Nothing prompts without a tap
(`docs/requirements.md` §7.5), and the Settings control stays.

## Consequences

- No schema change and no new dependency.
- There is no way into the app while access is declined: nothing could be
  read or saved.
