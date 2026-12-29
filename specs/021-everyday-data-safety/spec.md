# Feature Specification: Everyday actions never lose data in silence

**Feature Branch**: `claude/beautiful-darwin-xp4bp7`

**Created**: 2026-12-28

**Status**: Implemented — merged to main via PR [#84](https://github.com/adrisons/gym-log-app/pull/84)

> **Amended by ADR-0052:** A workout has no overall feeling or duration.

**Input**: Project owner (translated from Spanish): "Create a PR that solves
the critical points (P0) of issue #75. Follow the project's rules and code
quality, check that the solution is correct and robust, add tests that catch
regressions, and respect the design."

## Context *(mandatory)*

Issue #75 found four everyday actions that lose or duplicate data without a
word: a workout with a future date disappears from the diary and from every
export; going back or reloading drops the edits to a past workout; restoring a
backup on another device leaves two of each sample exercise; and a failed
export or undo looks like a successful one. Extends FR-1, FR-6 and FR-12, and
lifts a limitation accepted in spec 006.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A workout is never out of sight (Priority: P1)

**Independent Test**: log a workout dated tomorrow; it is in the diary and in
the exported file.

**Acceptance Scenarios**:

1. **Given** a workout with any date, **Then** the diary, both exports, the
   import preview, the storage size and "Delete old data" all count it.
2. **Given** the logging form, **When** its date is in the future, **Then** it
   says so and that Insights won't count it until then; logging is not blocked.

### User Story 2 - Leaving with unsaved edits asks first (Priority: P1)

**Independent Test**: edit a past workout and use the browser's back button;
the app asks, and "Keep editing" shows the edits as they were.

**Acceptance Scenarios**:

1. **Given** unsaved edits in a past workout, **When** it is left by any link,
   the browser's back button or the phone's back gesture, **Then** the app asks
   whether to save, discard or keep editing.
2. **Given** that question, **When** Save or Discard is chosen, **Then** the app
   goes where the user was heading. If saving fails, it stays and says so.
3. **Given** unsaved edits, **When** the page is reloaded or closed, **Then**
   the browser shows its own warning.
4. **Given** no unsaved edits, **Then** nothing is asked.

### User Story 3 - Restore a backup on another device (Priority: P1)

**Independent Test**: import a backup into a new installation; Exercises lists
each sample exercise once.

**Acceptance Scenarios**:

1. **Given** exercises never used here, **When** the file brings others with the
   same name, **Then** the preview says how many will be replaced, and importing
   leaves only the ones in the file.
2. **Given** exercises used here whose name is also in the file, **Then** the
   preview names them and offers to merge them, off by default. Merged, each
   keeps the workouts of both; otherwise both stay.
3. **Given** a workout in progress that names a replaced exercise, **Then** it
   goes on with the one that took its place.

### User Story 4 - Failures are said, and nothing is erased (Priority: P1)

**Independent Test**: make an export fail; Settings says "The export wasn't
saved" and offers to try again.

**Acceptance Scenarios**:

1. **Given** an export that fails, **Then** Settings says so and offers to try
   it again. Closing the file picker is not a failure.
2. **Given** undoing an exercise edit from a past workout fails, **Then** the
   screen says so, and Undo tries that same step again.
3. **Given** a workout with an overall feeling or a duration, **When** it is
   edited and saved, **Then** it still has them.

### Edge Cases

- Names match whatever their case, accents or surrounding spaces. Aliases don't
  count. A blank name matches nothing.
- An exercise with the same identifier in the file is replaced as before.
- The file holds two exercises with the same name: the one with workouts takes
  the place of the local one.
- A workout logged between the preview and the confirmation, also in another
  tab, follows the replacement too.
- While a file of the data folder can't be read, no exercise is replaced: that
  file may name it. The preview says both will be kept.
- A title still being typed counts as an edit when leaving.
- An import cut off halfway never leaves a workout naming an exercise that is
  gone; it finishes the next time the app opens.
- Undo of a workout in progress starts over after an import that replaces
  exercises: older steps could bring back one that is gone.

## Non-Goals *(mandatory)*

- Keeping unfinished edits of a past workout on the device.
- Asking about values typed in a set form that hasn't been confirmed.
- A form open in another tab during an import: as when merging or deleting an
  exercise today, it keeps the exercises it had.
- Matching exercises by alias, or undoing an import.
- A date limit, or planning workouts ahead.
- The P1 and P2 points of issue #75.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Whatever reads "all stored data" reads every workout, whatever
  its date. Insights and an exercise's progression read those until now.
- **FR-002**: A date in the future is said where it is chosen, never refused.
- **FR-003**: Every way out of a past workout with unsaved edits asks first,
  including a reload or a closed page, as far as the browser allows.
- **FR-004**: After saving or discarding from that question, the app goes where
  the user was heading.
- **FR-005**: The import preview finds local exercises with the name of one in
  the file. Those never used are replaced; those used are merged only if the
  user asks. Replaces the seed-exercise limitation of spec 006.
- **FR-006**: Replacing an exercise repoints every workout and the draft that
  name it, in one atomic write with the rest of the import.
- **FR-007**: Merging on import says before confirming that it can't be undone.
- **FR-008**: A failed export says it wasn't saved and can be tried again.
- **FR-009**: A failed undo of an exercise edit is said and keeps its step.
- **FR-010**: Saving an edited workout keeps every stored field that the screen
  doesn't edit.

### Key Entities

- No stored field is added or changed.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An export holds every stored workout that can be read.
- **SC-002**: Restoring a backup on a new installation leaves no exercise twice.
- **SC-003**: No way out within the app drops edits without a question.

## Assumptions

- Issue #75 left two decisions open. Edits are asked about, not kept on the
  device, and only exercises never used are replaced without asking. Both are
  the least surprising choice, and can be widened later.
- Browsers word their own reload warning, and some phones never show it.
