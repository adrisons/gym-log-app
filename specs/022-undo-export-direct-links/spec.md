# Feature Specification: Undo everywhere, a whole spreadsheet and working links

**Feature Branch**: `claude/sleepy-turing-g4hn6d`

**Created**: 2026-12-28

**Status**: Implemented — merged to main via PR #87

> **Amended by ADR-0052:** Feeling and duration are no longer exported.

**Input**: Project owner (translated from Spanish): "Create a PR that solves
points 14, 15 and 16 of issue #75. Follow the project's rules and code
quality, check that the solution is correct and robust, add tests that catch
regressions, and respect the design."

## Context *(mandatory)*

Issue #75 found that a workout deleted from its own screen is gone for good,
though the diary can undo the same deletion; that the spreadsheet export leaves
out the name the user gives a workout, and its feeling and duration; and that
opening or reloading any address other than the first one can show the host's
"not found" page. Extends FR-6, FR-12 and spec 009.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Undo a deletion wherever it was made (Priority: P1)

**Independent Test**: delete a workout from its "⋮" menu; the diary offers
Undo, and Undo brings the workout back.

**Acceptance Scenarios**:

1. **Given** a saved workout with no unsaved edits, **When** "Delete workout"
   is chosen, **Then** nothing is asked, the diary opens, and it offers to undo
   for 5 seconds, as for a deletion made there.
2. **Given** that offer, **When** Undo is chosen, **Then** the workout is back
   as it was stored.
3. **Given** unsaved edits, **When** "Delete workout" is chosen, **Then** the
   app asks first, saying Undo won't bring those edits back.
4. **Given** a long diary, **Then** the offer is on screen wherever the diary
   is scrolled.
5. **Given** the offer, **When** another screen is visited and the diary is
   opened again within the 5 seconds, **Then** it is still there.
6. **Given** Undo fails, **Then** the app says the workout wasn't brought back,
   on every screen with the app's header and on the logging form, until "Try
   again" succeeds. Meanwhile a reload or a closed page asks first, and no app
   update is offered.

### User Story 2 - The spreadsheet holds what was logged (Priority: P2)

**Independent Test**: name a workout and export the spreadsheet; the name is in
it.

**Acceptance Scenarios**:

1. **Given** a workout with a name, an overall feeling or a duration, **Then**
   each of its rows has them, in `sessionName`, `sessionFeeling` and
   `sessionDurationSeconds`, after the existing columns; what it lacks is an
   empty cell.
2. **Given** a name a spreadsheet would run as a formula, **Then** it is
   written as text.

### User Story 3 - Any address opens the app (Priority: P2)

**Independent Test**: on a browser that has never opened the app, open the
published address of the diary; the diary appears.

**Acceptance Scenarios**:

1. **Given** a first visit, **When** the address of any screen is opened, or
   reloaded without the offline copy, **Then** that screen appears.
2. **Given** an address of no screen, **Then** the app's own "not found"
   appears.

### Edge Cases

- A deletion that fails leaves the workout where it was: its screen says so and
  stays.
- Undo pressed before the deletion has finished waits for it. The 5 seconds
  count from the moment it finishes.
- Importing, deleting all or old data, and merging or deleting an exercise
  withdraw every offer to undo, failed ones included: writing a workout back
  could undo that, or name an exercise that is gone.
- After a multiple undo fails in part, "Try again" writes only what is missing.
- A backup that brings a deleted workout back is shown; the earlier deletion
  doesn't hide it.

## Non-Goals *(mandatory)*

- Undo that outlasts a reload or closing the app.
- Restoring unsaved edits of a deleted workout.
- A spreadsheet row for a workout with no sets, or importing the spreadsheet.
- A screen to write feeling, duration or notes.
- Block and exercise notes in the spreadsheet: no screen writes them.
- The host answering "200" to a direct link: it has no server to configure.
- The other points of issue #75.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Deleting a workout MUST be undoable for 5 seconds, from the
  diary's selection and from the workout's own screen alike.
- **FR-002**: A workout with no unsaved edits is deleted without a question;
  with them, the app asks first. Amends spec 004 FR-005 (ADR-0019).
- **FR-003**: The offer to undo MUST be visible without scrolling and outlive
  leaving the diary.
- **FR-004**: A failed undo MUST be said and be retriable until it succeeds.
- **FR-005**: The spreadsheet export MUST include each workout's name, overall
  feeling and duration in seconds. Extends spec 006 FR-009.
  _(Amended by ADR-0052: feeling and duration are no longer
  exported; only the name is.)_
- **FR-006**: The published app MUST open at the address of any of its screens.

### Key Entities

- No stored field is added or changed.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: No single action deletes a workout for good from a screen.
- **SC-002**: Every field of a workout that the app's screens can write is in
  the spreadsheet.
- **SC-003**: A first visit to any screen's address shows that screen.

## Assumptions

- Undo restores what was stored, not what was on screen: saving unsaved edits
  through Undo would save what the user never chose to save.
- Feeling and duration are exported: they are stored, and an import can bring
  them.
