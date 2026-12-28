# Feature Specification: Set entry and design fidelity

**Feature Branch**: `013-set-entry-and-design-fidelity`

**Created**: 2026-12-26

**Status**: Implemented — merged to main via PR #71

## Context

Feedback from the project owner on the redesign (`specs/012-visual-redesign/`)
after using it. Behaviour and stored data stay as they are unless listed.

## Requirements

- **FR-001**: Reps and weight with no effort is entered on the card's line, at
  the size of a logged value, with a short weight field and a check outlined
  like "Add set".
- **FR-002**: Every other field combination is added and edited in a dialog;
  the set's line appears once saved. No dialog opens without a tap.
- **FR-003**: Reps are typed. Effort is a slider with a bubble naming the
  level; a logged set still shows effort as a coloured edge.
- **FR-004**: A bodyweight load is Bodyweight, Added or Assisted, with a
  positive figure.
- **FR-005**: "Add set" has the same fill as "Duplicate last".
- **FR-006**: A block's title has no fill of its own unless pinned over content.
- **FR-007**: A session's title is large, under the header's buttons, with the
  date as a line of text. Tapping the title renames the session; on a new
  session, tapping the date edits it. A past session's date stays read-only,
  as before.
- **FR-008**: Icons follow the mockups; the menu is two lines with no circle.
- **FR-009**: The diary's and catalogue's search has a clear button and keeps
  "Select" on its line.
- **FR-010**: Selected rows are visibly separate from each other.

## Success Criteria

- **SC-001**: Every load type, volume kind and effort setting can still be
  added, edited, duplicated, deleted and undone.
- **SC-002**: Nothing overflows at 320px width, in both themes.

## Non-Goals

- Other screens' titles; the navigation menu; any schema change.
