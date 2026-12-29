# Feature Specification: Quick with a long history, a smaller first download

**Feature Branch**: `claude/laughing-carson-c2zv54`

**Created**: 2026-12-28

**Status**: Implemented — PR [#86](https://github.com/adrisons/gym-log-app/pull/86)

> **Amended by ADR-0052:** the search screen is gone; US3 and FR-004 apply to
> the workout and exercise screens.

**Input**: Project owner (translated from Spanish): "Create a PR that solves
points 17, 18 and 9 of issue #75. Follow the project's rules and code quality,
check that the solution is correct and robust, add tests that catch
regressions, and respect the design."

## Clarifications

### Session 2026-12-28

- Q: The repository is public with no license file. → A: Keep all rights
  reserved, and say so.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - An exercise's progression with years of history (Priority: P2)

**Independent Test**: with hundreds of workouts of one exercise, open its
progression: it shows at once, the chart is readable and the list completes by
itself.

**Acceptance Scenarios**:

1. **Given** more sessions than a screenful, **When** the screen opens, **Then**
   the newest rows show first and the rest follow with no action.
2. **Given** more than 60 chart values, **Then** the last 3 months keep one
   point per session, older ones keep one point per month (quarter or year
   beyond 36 older points), and a sentence under the chart says so.
3. **Given** 60 values or fewer, **Then** every session has its point.
4. **Given** grouped points, **Then** the personal record keeps its own point
   and its mark, and the chart's description for screen readers still counts
   every session.

### User Story 2 - Insights with a long history (Priority: P2)

**Acceptance Scenarios**:

1. **Given** any history, **Then** Insights shows the same cards as before,
   going through the history once to sort it by exercise.

### User Story 3 - A lighter first visit (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a first visit, **Then** the workout, search and exercise screens
   are not in the first download; they arrive while the app is idle, or when
   opened if that comes first.
2. **Given** a direct link to one of them, **Then** it opens.
3. **Given** the build, **Then** it has no oversized-file warning.

### User Story 4 - Documents that say how things are (Priority: P2)

**Acceptance Scenarios**:

1. The README says which phase comes next, that the repository is public, what
   `main`'s protection does, and that all rights are reserved.
2. Spec 021 says it is implemented.

## Non-Goals *(mandatory)*

- The other points of issue #75.
- Loading only part of the history from storage.
- Changing any computed number, record or insight.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: An exercise's session list MUST show its newest rows at once and
  complete in steps, as the diary does.
- **FR-002**: A chart with more than 60 values MUST group those older than 3
  months by month, quarter or year (the finest that leaves at most 36 older
  points), each point being the best session of its period, and MUST say so.
- **FR-003**: Insights MUST group the history by exercise once.
- **FR-004**: The workout, search and exercise screens MUST NOT be part of the
  first download; the diary and logging screens MUST be.
- **FR-005**: The first-download limit MUST be lowered to what this leaves,
  plus a small margin.

## Success Criteria *(mandatory)*

- **SC-001**: With 1,000 workouts and a 4× slower CPU, an exercise's
  progression shows in under 1.5 s.
- **SC-002**: The first download is smaller than before (184.3 kB).

## Assumptions

- "Best" is the highest value of the charted metric, which for assisted work is
  the least assistance, as in the records.
