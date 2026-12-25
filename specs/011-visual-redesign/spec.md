# Feature Specification: "Pizarra" visual redesign

**Feature Branch**: `redesign-pizarra`

**Created**: 2026-12-26

**Status**: Implemented — PR #70

**Input**: User description: "Visual redesign 'Pizarra', approved by the
owner from mockups: slate texture, fluorescent yellow accent, a geometric
face for titles contrasted with a light italic for details, hairline lists,
filled-row selection with a bottom dock, restyled buttons. Presentation
only; every current functionality preserved."

## Context *(mandatory)*

The app works but the owner wants a calmer, clearer and more characterful
interface. Several rounds of mockups ([design
canvas](https://claude.ai/artifact/CUeiRZZrEisA59qA3cRHkk)) converged on the
direction called "Pizarra" (slate). This feature applies it to the whole app
without changing what the app does. It targets v1 of
`docs/requirements.md` §9 (no new functional requirement), revises
`docs/design.md` and the notes in `docs/requirements.md` that describe the
old look (FR-2, FR-6), and supersedes parts of ADR-0025, ADR-0027, ADR-0028,
ADR-0029 and ADR-0030.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Read and log with a clearer visual hierarchy (Priority: P1)

The lifter opens the diary or a session and reads dates, names and set values
at a glance, in either theme.

**Why this priority**: it is the logging path and the main reason for the
change.

**Independent Test**: walk the diary, new session and session detail in both
themes and check the requirements FR-001 to FR-009.

**Acceptance Scenarios**:

1. **Given** dark theme, **When** any screen is shown, **Then** it has a
   slate-textured blue-black ground, a fluorescent yellow accent and
   light grey-green secondary text.
2. **Given** light theme, **When** accent text is shown (month, block title,
   current destination, session date), **Then** it reads as dark text on a
   yellow marker stroke, never as yellow text on a light ground.
3. **Given** a logged exercise, **When** its sets are shown, **Then** they are
   numbered and their values are visibly larger than surrounding text.
4. **Given** either theme, **When** the back or undo control sits in the
   header, **Then** it is clearly visible on its own solid circle.

### User Story 2 - Select and delete several items (Priority: P2)

The user presses Select on the diary or Exercises, taps rows and deletes them.

**Why this priority**: the owner found the current selection bar and ringed
cards out of place.

**Independent Test**: select two sessions and two exercises; delete and undo.

**Acceptance Scenarios**:

1. **Given** selection is on, **When** a row is tapped, **Then** the whole row
   takes a contrasting fill (no radio button, checkbox or ring).
2. **Given** selection is on, **Then** a dock at the bottom, where the
   screen's floating action was, shows the count, Cancel and Delete, with
   Delete in the accent and not in red. "Select" itself is gone while
   selection is on, leaving no gap.
3. **Given** nothing is selected, **Then** Delete is visibly disabled.
4. **Given** a selection is deleted, **Then** the same undo (diary) or
   confirmation (Exercises) as today applies.

### User Story 3 - Comfortable buttons (Priority: P2)

**Acceptance Scenarios**:

1. **Given** any button with a leading plus, **Then** the icon is separated
   from its label by at least 12px.
2. **Given** light theme, **Then** primary buttons are flat yellow with dark
   text and no dark outline.
3. **Given** an exercise with its add form closed, **Then** "Add set" has a
   yellow outline with no shadow or fill tint, and "Duplicate last" a neutral
   one.

### Edge Cases

- Long exercise or session names still truncate or wrap as today.
- At 320px width the selection dock wraps instead of overflowing.
- The dock never hides the last row, and the scroll-to-top button and scroll
  handle stay clear of it.
- With reduced transparency, surfaces are solid and the texture stays behind
  them. With reduced motion, no entrance or press animation.
- Offline with fonts not cached, the system fallback faces are used.
- A theme chosen in Settings still overrides the device preference.

## Non-Goals *(mandatory)*

- New functionality, including "select all".
- Changes to data, storage, domain or application layers.
- Redrawing Insights, Settings, dialogs, drawers or charts beyond inheriting
  the new tokens, type and button styles.
- Self-hosting fonts.
- Replacing the red of destructive confirmations inside dialogs.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Both themes MUST use the Pizarra palette (values in
  [plan.md](plan.md)); dark accent `#DCFF00`, dark secondary text `#CDE1E1`.
  In light, every use of the accent as text, line or focus indicator is dark
  ink; yellow appears only as a fill, a marker behind dark text, or a
  decorative outline on a control whose label identifies it. The former
  orange highlight becomes this yellow; "⋮" menus take the text colour.
- **FR-002**: Titles, interface text and figures (tabular) MUST use
  Manrope, replacing the separate monospaced face; details (month,
  weekday, movement line, block summary, column headings, session date
  label, selection noun, list closing line) MUST use Newsreader Light
  italic.
- **FR-003**: Screen titles MUST be the heaviest text on their screen.
- **FR-004**: The ground MUST carry a static slate texture that never
  intercepts input or reduces text below the contrast minimum.
- **FR-005**: Diary and Exercises MUST list items as rows divided by hairlines
  rather than separate cards; a diary row shows the day number and weekday.
- **FR-006**: A block MUST show its title over a hairline, without a tinted
  panel; its exercises remain cards, and the title still pins while its
  contents scroll, on a backing that keeps cards passing under it from
  showing through its text.
- **FR-007**: Set rows MUST show their position number within their exercise,
  renumbering at once on delete or undo, aligned with the add-set row; effort tone, edit on
  tap and delete remain.
- **FR-008**: Selection mode MUST follow User Story 2.
- **FR-009**: Buttons MUST follow User Story 3, with semibold, slightly
  spaced labels.
- **FR-010**: Every existing control, accessible name, keyboard behaviour,
  focus return, undo and confirmation MUST keep working.
- **FR-011**: Text MUST meet 4.5:1 contrast (3:1 for large text), and the
  focus indicator 3:1, in both themes. A selected row's fill MUST differ
  from the ground by at least 3:1, so selection is not told by hue.
- **FR-012**: The browser and installed-app chrome colours MUST follow the
  new palette.

## Success Criteria *(mandatory)*

- **SC-001**: All existing automated behaviour tests pass; any change to one
  is limited to how something looks, not what it does.
- **SC-002**: A set is still recorded with the same number of taps as before.
- **SC-003**: Every text/ground pair in the palette meets FR-011.
- **SC-004**: No screen scrolls sideways at 320px width.

## Assumptions

- The mockups show only some screens; the rest inherit the new tokens.
- On screens wider than a phone the dock is centred and width-limited.
- Fonts load from the same provider as today.
