# Feature Specification: Sample exercises on first launch

**Feature Branch**: `019-first-launch-catalogue`

**Created**: 2026-12-28

**Status**: Implemented — merged to main via PR #82

**Input**: User description: "Create a PR that fixes item 5 of issue #75."

## Context *(mandatory)*

Issue #75 item 5: in Chrome and Edge a first launch shows "No exercises in
your catalogue yet". The app stores the sample exercises
([ADR-0005](../../docs/decisions/ADR-0005-seed-exercise-catalogue.md), D9) at
startup, but these browsers only let the user choose the data folder after a
tap, so there is nowhere to store them and they are dropped. Browser storage
(Safari, iOS) is not affected.

**Phase**: v1 (fix of FR-1 and D9; no new screen).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The samples are there from the first launch (Priority: P1)

**Independent Test**: open the app with no data folder chosen and check that
Exercises and the logging form offer the sample exercises.

**Acceptance Scenarios**:

1. **Given** no folder was ever chosen, **When** the app opens, **Then** the
   sample exercises are listed, no dialog appears, and no notice says that
   changes aren't saved.
2. **Given** the samples are shown and nothing is stored, **When** the user
   logs a workout with one and chooses an empty folder, **Then** the folder
   holds the whole sample catalogue and the workout, and both are still there
   after a reload.

### User Story 2 - A folder that already has data is left as it was (Priority: P1)

**Independent Test**: with the samples shown, choose a folder that holds its
own catalogue and check that no sample was added to it.

**Acceptance Scenarios**:

1. **Given** the chosen folder has a catalogue, **When** the first save
   reaches it, **Then** its catalogue gains no sample exercise that nothing of
   the user's names.
2. **Given** the user entered a workout with a sample before choosing that
   folder, **When** it is saved there, **Then** that one sample is added with
   it, so the workout never names a missing exercise.
3. **Given** an empty folder, **When** the first thing done with it is
   restoring a backup, **Then** the catalogue is the backup's, with no extra
   set of samples.

### Edge Cases

- The user closes the folder dialog: the samples stay on screen, and are
  stored with the first save that does get a folder.
- The user renames, recategorises, merges or deletes a sample before any
  folder exists: that is their own change, so it is kept, reported as not
  saved until a folder is chosen, and written to it.
- Merging or deleting samples is the first save: it works as on any catalogue.
- The folder's catalogue file is damaged: it is left untouched. A workout
  saved meanwhile with a sample is stored, and that sample's name is missing
  until the file is repaired; holding the workout back would be worse.
- A list still on screen offers a sample after a folder with its own catalogue
  was opened: what is saved with it brings the sample along.
- "Delete everything" is the first save: the result is the samples it resets
  to, once.
- A folder already chosen whose catalogue is empty gets the samples at launch,
  as before. This includes a user who deleted every exercise: the app already
  did this, although ADR-0005 says the samples are seeded once.
- Two tabs on a first launch: the first one to choose the folder stores its
  samples; the other adds only the samples its own records name.

## Non-Goals *(mandatory)*

- Recognising samples of the same name across installations, or merging them
  (issue #75 item 3).
- Keeping anything across a reload while no folder is chosen (spec 014).
- Changing the sample list or the browser-storage behaviour.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: With an empty catalogue, the samples MUST be offered from the
  first screen, on every kind of storage, with no dialog.
- **FR-002**: While no folder is chosen, the samples alone MUST NOT count as
  unsaved changes.
- **FR-003**: The samples MUST be stored, as the user left them (none that was
  deleted or merged away), with the first save that reaches a folder with no
  exercises.
- **FR-004**: A folder that has exercises MUST NOT get samples, except those
  the user changed (FR-005) and those named by a workout or draft being saved
  to it, whenever that save happens.
- **FR-005**: A change the user makes to a sample MUST be kept like a change
  to any exercise.
- **FR-006**: An import that brings exercises MUST NOT add samples that
  nothing of the user's names.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a first launch in Chrome, all 12 samples can be picked with no
  step before it.
- **SC-002**: No stored workout or draft ever names an exercise that the folder
  doesn't have because of this change.

## Assumptions

- A folder "has exercises" when its catalogue lists at least one.
