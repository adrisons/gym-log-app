# Feature Specification: Storage Failure Recovery

**Feature Branch**: `014-storage-failure-recovery`

**Created**: 2026-12-25

**Status**: Implemented — merged to main via PR #62

**Input**: User description: "Create a PR that fixes the urgent problems
found in the review (issue #57, P0 items 1–4), with regression tests."

## Context *(mandatory)*

Issue #57 reproduced four ways in which the app loses training data or stops
working without saying so: a screen that stays blank when reading fails, a
workout celebrated as saved while it only exists in memory, one bad file that
makes the whole diary unreadable, and concurrent writes that overwrite each
other. All of them break `docs/requirements.md` §1.2 (data ownership, logging
always works) and constitution Principles I and II.

[ADR-0044 (reconnect folder on launch)](../../docs/decisions/ADR-0044-reconnect-folder-on-launch.md)
already covers a folder that is disconnected when the app opens. This feature
covers everything that can fail after that.

**Phase**: v1 (hardening of FR-1, FR-11, FR-12 and FR-16; no new screen).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - No screen is ever left blank (Priority: P1)

Whatever fails, the user reads what happened and has a way forward.

**Independent Test**: make reading fail on each screen and check that a
message and a retry appear, and that the retry recovers the screen.

**Acceptance Scenarios**:

1. **Given** stored data can't be read, **When** the user opens the diary, a
   session, a progression, the insights, the exercises, the search or the
   logging form, **Then** the screen says so and offers "Try again".
2. **Given** a screen is showing that message, **When** the folder is
   reconnected, **Then** the screen loads by itself.
3. **Given** the folder is disconnected while the app is open, **When** the
   user is on any screen, the logging form included, **Then** a notice offers
   to reconnect it.
4. **Given** the preferences can't be read, **When** the user opens Settings,
   **Then** Settings still opens, with the data tools available and a message
   instead of the preferences.
5. **Given** an address with no screen, or a session that no longer exists,
   **When** the user opens it, **Then** the app says so and links to the diary.
6. **Given** a screen fails unexpectedly, **When** it can't be drawn, **Then**
   the app says so and offers to reload.

### User Story 2 - "Saved" means saved (Priority: P1)

**Independent Test**: log a workout and cancel the folder dialog; the app
must say the workout isn't saved yet and must not celebrate.

**Acceptance Scenarios**:

1. **Given** no folder has been chosen, **When** the user logs a workout and
   closes the folder dialog, **Then** nothing is celebrated and a notice says
   that the changes are only in the open app, with a "Choose folder" button.
2. **Given** that notice, **When** the user chooses a folder, **Then**
   everything held in memory is written to it and the notice goes away.
3. **Given** a change to the session can't be stored, **When** the user is on
   the logging form, **Then** the form keeps the change, says it isn't saved
   and offers "Try again".
4. **Given** "Log workout" can't store the workout, **When** the user taps it,
   **Then** the user stays on the form, with the workout intact.

### User Story 3 - One bad file never takes the rest down (Priority: P1)

**Independent Test**: put a damaged session file in the folder; the diary
must list every other session and name the damaged file.

**Acceptance Scenarios**:

1. **Given** a session file that can't be read, **When** the diary, insights
   or progression load, **Then** they show every readable session, and a
   notice names the file. The file is not changed or deleted.
2. **Given** an import file with an unusable identifier, date or number,
   **When** the user picks it, **Then** it is refused before the preview and
   nothing is written.
3. **Given** a file above the size limit, **When** the user picks it, **Then**
   it is refused without being read.
4. **Given** an interrupted import that can never finish, **When** the app
   next reads or writes, **Then** the pending import is set aside once, the
   notice names it, and the app keeps working.

### User Story 4 - Simultaneous catalogue changes don't overwrite each other (Priority: P1)

**Independent Test**: save several exercises at the same time, from one tab
and from two; every one must be stored.

**Acceptance Scenarios**:

1. **Given** several changes to the catalogue made at the same time, in one or
   more tabs, **When** they finish, **Then** all of them are stored.
2. **Given** a merge or a delete of an exercise is interrupted halfway,
   **When** the app opens again, **Then** it is completed.

### Edge Cases

- The catalogue file itself is damaged: screens still open, without exercise
  names. No change to the catalogue is accepted, so the file is never
  replaced by an almost empty one. That includes an import with exercises:
  the file has to be repaired, or moved out of the folder, first.
- An exercise is merged or deleted while a workout is damaged: it goes ahead,
  or one bad file would block it forever. If that workout is repaired later,
  it still names the old exercise.
- The version file is damaged: it counts as the oldest version, because
  refusing would block every save. See ADR-0035 for the risk.
- The folder holds a change a newer version left unfinished: nothing is shown
  or written until the app is updated.
- The draft or the preferences file is damaged: a copy is kept before the
  next save replaces it, because logging must not stop.
- The device runs out of space halfway through an import, a merge or a
  delete: it stays pending and finishes when there is space. Until then the
  data is shown as if it had finished, never half changed, and writing says
  why it can't. It is not set aside, since it can still finish.
- The folder chosen after working without one already holds another
  unfinished workout, or a damaged file: a copy of it is kept. Its preferences
  stay, except the ones changed meanwhile.
- The folder is chosen, or reconnected, with the logging form open: a workout
  being written stays; an empty form offers the one the folder holds.
- "Delete everything" is asked for while something else can't be finished or
  doesn't fit: it goes ahead, since it deletes that too, and nothing waiting
  in memory comes back. If it is cut off once started, it says that it will
  finish later, and the form is emptied.
- An app update is ready while something isn't saved: it isn't offered until
  it is, because updating reloads the app.
- The folder dialog is cancelled more than once: each cancel is a normal
  outcome, never an error.
- A file from a pre-v5 export with a `band` load is still accepted (ADR-0016).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Every screen that reads stored data MUST replace a failed load
  with a message and a retry, and MUST retry by itself once access returns.
- **FR-002**: A notice on every screen MUST say when the folder is
  disconnected, or when changes are held only in memory, and offer the fix.
- **FR-003**: Settings MUST open when the preferences can't be read, with the
  data tools available and a message instead of the preferences.
- **FR-004**: An unknown address, a missing session and an unexpected failure
  MUST each show a message and a way out.
- **FR-005**: A workout MUST only be celebrated once it is stored durably.
- **FR-006**: A failed save on the logging form MUST keep what was entered,
  say so, and offer a retry. It MUST NOT block entering more sets.
- **FR-007**: A file that can't be read MUST be skipped, named to the user and
  left as it is, or copied before a save replaces it. Only "delete
  everything" removes it, and says so first. Exporting MUST say which files
  it leaves out.
- **FR-008**: An import MUST be refused before the preview when any
  identifier, date or number in it is unusable, or when it is over 50 MB. Dates
  MUST be stored in the one form the app compares. An import or deletion
  confirmed before its folder was open MUST be asked for again if that folder
  already held data.
- **FR-009**: A pending multi-file change that can't be completed MUST be set
  aside instead of being retried forever. Only damaged content or an
  impossible file name counts: anything else can be solved.
- **FR-010**: Changes to the data folder MUST be applied one at a time,
  across every open tab.
- **FR-011**: Merging and deleting an exercise MUST be all-or-nothing on
  every device.

- **FR-012**: Saving a preference MUST change only that one in what is stored.
  Opening a folder MUST show what it holds, whichever action opened it.

### Key Entities

None new. Storage status (spec 009) gains two derived facts: whether changes
are held only in memory, and which files can't be read. Neither is stored.

## Success Criteria *(mandatory)*

- **SC-001**: None of the failures reproduced in issue #57's P0 list leaves a
  blank screen.
- **SC-002**: No workout is announced as saved and then missing after a
  reload.
- **SC-003**: With one damaged file among many, 100% of the readable sessions
  are shown.
- **SC-004**: 100% of simultaneous catalogue changes are kept.
- **SC-005**: Logging a set takes no more taps or steps than before.

## Non-Goals *(mandatory)*

- Changing where data is stored first (browser storage or folder). That
  reopens ADR-0002 and is the owner's decision (issue #57).
- Repairing a damaged file.
- Two tabs editing the same workout: the last one saved stays. _(Superseded by
  spec 023.)_
- "Delete everything" reaching what another open tab still holds only in
  memory: that tab says it isn't saved, and stores it with its next change.
- Issue #57's P1 and P2 items.

## Assumptions

- 50 MB is far above any real export (years of training take a few MB).
- Reviewed with the `spec-reviewer` and `schema-guardian` subagents. No canonical
  entity or stored field changes, so the schema version stays at 6. The
  journal gains a kind (`catalogue-change`); like the rest of it, it lives
  only while a change is being applied.
