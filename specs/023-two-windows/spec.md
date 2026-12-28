# Feature Specification: Two windows never overwrite each other

**Feature Branch**: `claude/busy-newton-7r3uy5`

**Created**: 2026-12-28

**Status**: Implemented — merged to main via PR #88

**Input**: Project owner (translated from Spanish): "Create a PR that solves
point 13 of issue #75. Follow the project's rules and code quality, check that
the solution is correct and robust, add tests that catch regressions, and
respect the design."

## Context *(mandatory)*

Item 13 of issue #75: with the app open twice (two tabs, or the installed app
and a tab), the last save wins without a word, and a workout deleted in one
window comes back when the other saves it. A save writes the whole workout
without looking at what is stored. The unfinished new workout is shared by
every window and had the same problem. Extends FR-1 and FR-6.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Saving a past workout (Priority: P1)

**Independent Test**: open a workout twice, save in one, then in the other.

**Acceptance Scenarios**:

1. **Given** a workout saved elsewhere since it was opened, **When** it is
   saved, **Then** nothing is written and the app asks: keep my version, use
   the other one, or keep editing.
2. **Given** a workout deleted elsewhere, **When** it is saved, **Then** nothing
   is written and the app asks: save it again, leave it deleted, or keep
   editing.
3. **Given** no edits, **When** "Save session" is tapped, **Then** the app
   leaves without writing or asking, whatever happened elsewhere.

### User Story 2 - The unfinished new workout (Priority: P1)

**Independent Test**: open the new-workout screen twice and add an exercise in
each.

**Acceptance Scenarios**:

1. **Given** the stored workout was changed, replaced, logged or discarded
   elsewhere, **When** this window would write it, **Then** nothing is written,
   what is on screen stays, a banner says which of the four happened ("logged"
   before any other), and two buttons choose a version.
2. **Given** a workout logged elsewhere, **When** this window's version is kept,
   **Then** it becomes a new workout; the logged one is not touched.
3. **Given** a pending workout changed elsewhere after it was offered, **Then**
   "Recover" brings it as it is now, and "Discard" keeps it and offers it again,
   saying it changed. One logged or discarded meanwhile is recovered with the
   question above.
4. **Given** workouts deleted in the diary, **When** Undo is tapped, **Then**
   each comes back as it was stored when deleted; one already deleted or saved
   again elsewhere is left as it is, and said.

### Edge Cases

- The other window saves again while the question is open: asked again.
- The version kept names an exercise merged elsewhere: it names the one that
  took its name. One deleted elsewhere is stored again.
- Merging or deleting an exercise elsewhere counts as a change to the
  unfinished workout that names it.
- A change to an empty form (its date, its title) never removes a workout
  another window stored.
- Away from the form, the banner leads back to it to choose.
- A workout left in a data folder by an earlier visit, never shown to this
  window, is copied aside as before (spec 014), not asked about.

## Non-Goals *(mandatory)*

- Updating an open screen as soon as another window writes.
- Merging two versions of a workout.
- Asking when a workout is deleted: deleting is what the user asked for.
- Changes to exercises or preferences made in two windows.
- Two devices or programs writing the same data folder at the same instant
  (the check is atomic between windows of this app only).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A save of a past workout checks, in the same atomic write, that
  it is still as it was opened, and otherwise writes nothing.
- **FR-002**: Every write of the unfinished workout checks the same, including
  logging and discarding it. Logging it and removing it are one write.
- **FR-003**: A refused write is said, never silent, and the user chooses.
- **FR-004**: Nothing on screen is lost until the user chooses.
- **FR-005**: A logged workout is never written over by logging another
  window's copy of it.
- **FR-006**: Keeping a version never leaves a workout naming an exercise that
  isn't stored.

### Key Entities

- No stored field is added or changed.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Neither case reported in issue #75 loses or restores data without
  an explicit choice.
- **SC-002**: With one window, no new question or banner ever appears.

## Assumptions

- Issue #75 asks to "say so and let the user choose"; choosing a whole version
  is the simplest form of that.
