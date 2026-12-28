# ADR-0042: Offer the samples before there is a folder

## Status

Accepted. Amends ADR-0005 (when the samples are written).

## Context

[Issue #75](https://github.com/adrisons/gym-log-app/issues/75) item 5: Chrome
and Edge only let the user choose the data folder after a tap, so the write of
the sample exercises at startup failed and the catalogue started empty.

## Decision

1. **The app offers the samples to the storage** (`seedCatalogue`), which
   stores them if its catalogue is empty.
2. **With no folder they are held in memory**, listed like any exercise, and
   are not "unsaved changes".
3. **The first save stores them** in a folder with no exercises.
4. **A folder with its own catalogue gets none**, except a sample the user
   changed or one that a saved workout or draft names.

## Alternatives considered

- **Queue them as any write without a folder.** The notice would say "not
  saved" before the user did anything, and they would be merged into a folder
  that already had its own.
- **Ask for the folder on first launch.** It puts a step before the app.
- **Keep them in the app and never store them.** A workout would name an
  exercise its folder doesn't have.

## Consequences

- One new port method. No schema change.
- A workout entered with a sample before choosing a folder that has an
  exercise of the same name leaves two; they can be merged.
