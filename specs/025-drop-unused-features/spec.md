# Feature Specification: Drop features that add no value

**Feature Branch**: `claude/exciting-dijkstra-tvpqfh`

**Created**: 2026-12-29

**Status**: Implemented — PR [#89](https://github.com/adrisons/gym-log-app/pull/89)

**Input**: Project owner (translated from Spanish): "Create a PR to remove: the
search screen, templates, a workout's overall feeling and duration, warm-up and
to-failure sets."

## Context *(mandatory)*

Issue #75 reviewed each promise of `docs/requirements.md` against the code.
These four are unreachable or unbuilt. Phase: v1.1 clean-up.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nothing changes in daily use (Priority: P1)

**Acceptance Scenarios**:

1. **Given** workouts logged in the app, **When** it updates, **Then** the
   diary, records, charts and Insights show the same as before.
2. **Given** Exercises or an exercise picker, **Then** searching works as
   before.

### User Story 2 - Old data still opens (Priority: P1)

**Acceptance Scenarios**:

1. **Given** data from the previous version, **When** it opens, **Then** no
   workout is rewritten.
2. **Given** a backup with a feeling, a duration or a warm-up set, **When** it
   is imported, **Then** it is accepted and the set counts like any other.

## Non-Goals *(mandatory)*

- The other features issue #75 proposed to drop (muscle groups, block types,
  one-sided exercises, the completed mark, sharing as image, progress opt-out).
- Building anything.
- The `duration` kind of a set (a 45-second plank), which stays.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The separate exercise search screen MUST NOT exist.
- **FR-002**: Session templates MUST be removed from the requirements.
- **FR-003**: A workout MUST have no overall feeling or duration, and a set no
  kind.
- **FR-004**: Data and backups from earlier versions MUST open, and the upgrade
  MUST NOT rewrite them. Saving a workout again may drop a set's old kind.
- **FR-005**: The spreadsheet MUST NOT have columns for the removed fields.

### Key Entities

- `Session` loses `overallFeeling` and `durationSeconds`; `Set` loses
  `setKind`. Schema v9 (ADR-0052).

## Success Criteria *(mandatory)*

- **SC-001**: No screen, document in force or spreadsheet column offers the four
  features; documents mention them only to say they were removed.
- **SC-002**: The full quality gate passes.

## Assumptions

- A former warm-up set becomes a normal set rather than being hidden or deleted.
