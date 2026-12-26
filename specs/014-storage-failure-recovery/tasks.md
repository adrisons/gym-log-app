# Tasks: Storage Failure Recovery

Each story ships with the tests that reproduce its failure.

## Foundational

- [x] T001 Extend `StoragePort`, `StorageStatus` and `StorageError`; adapt the
  three adapters
- [x] T002 Extract file helpers and the exercise cascade from the folder
  adapter

## User Story 4 - Simultaneous changes

- [x] T003 [US4] Contract scenarios: parallel saves, in one and two instances
- [x] T004 [US4] Run every folder operation under a lock
- [x] T005 [US4] Journal merge and delete; test an interrupted merge

## User Story 3 - One bad file

- [x] T006 [US3] Skip, keep and report unreadable files
- [x] T007 [US3] Set aside a pending change that can't finish
- [x] T008 [US3] Validate identifiers, dates, numbers and size on import

## User Story 2 - "Saved" means saved

- [x] T009 [US2] Report changes held in memory; choose a folder on demand
- [x] T010 [US2] `saveFailure`/`retrySave` and the logging form's message
- [x] T011 [US2] Celebrate only a durable save

## User Story 1 - No blank screen

- [x] T012 [US1] `useScreenLoad`/`LoadFailed` on every reading screen
- [x] T013 [US1] `StorageNotice` in both shells
- [x] T014 [US1] Error boundary, unknown address and missing session

## Polish

- [x] T015 End-to-end tests of the reproduced failures in the built app
- [x] T016 Update `docs/requirements.md`, `docs/design.md` and the ADR
