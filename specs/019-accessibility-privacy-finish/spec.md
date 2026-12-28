# Feature Specification: Accessibility, privacy and an installed-app finish

**Feature Branch**: `claude/modest-fermi-amsrqj`

**Created**: 2026-12-28

**Status**: Implemented — PR #83

**Input**: Project owner, issue #75, items 6 (accessibility), 7 (privacy and
offline) and 8 (it should look like an app once installed).

## Context *(mandatory)*

A review of the app found that a screen-reader user can't tell that the page
changed, some controls are smaller than the project's own target, opening the
app contacts a third party for its typefaces, the browser is never asked to
keep the data, and in dark mode the status bar and the browser's own controls
stay light. Targets v1.1 (the current phase). Implements
`docs/requirements.md` §7.1, §7.3, §7.4 and `docs/design.md` §3.3, §5.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Know where you are and reach every control (Priority: P1)

**Independent Test**: with a keyboard or a screen reader, open the menu, go to
Insights and back; each screen is named and focus is on its title.

**Acceptance Scenarios**:

1. **Given** any screen, **Then** the page's title names it, followed by the
   app's name; a workout is named by its name or date, an exercise by its name,
   a new workout by its name or "New session".
2. **Given** the user moves to another screen, **Then** focus is on that
   screen's title, once it is known, going back included. On first load, and when the new screen has
   already put focus in one of its own controls, focus is left alone.
3. **Given** the app menu is open, **Then** it is announced as a list of links,
   with the current screen marked, and Tab moves through it. Choosing the
   current screen leaves focus on the menu's button.
4. **Given** the block's collapse arrow, a block's title and the headings over
   the sets (whatever they are called), **Then** each answers a tap on an area
   of at least the project's target size, without looking bigger and without
   taking taps meant for another control.
5. **Given** a logged set, **Then** the name of its button starts with the
   values it shows, and still says the effort.
6. **Given** something was deleted, **Then** it is announced once, with how long
   it can be undone; the countdown is shown but not announced.

### User Story 2 - Read the progression chart without seeing it (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a progression chart, **Then** it has a name with its metric, and a
   description with how many sessions it covers, the first and latest values
   with their dates, and the highest.
2. **Given** either theme, **Then** the labels on its axes meet the minimum
   contrast for text.

### User Story 3 - Nothing leaves the device, and the data stays (Priority: P1)

**Independent Test**: open the app and then go offline; no request ever went to
another site, and the typefaces are still there.

**Acceptance Scenarios**:

1. **Given** the app is opened, **Then** every file it needs comes from its own
   site, typefaces included, and they are kept for offline use.
2. **Given** the user saves a workout or confirms an import, **Then** the app
   asks the browser to keep its data permanently, within that tap
   (`docs/requirements.md` §7.5) and without waiting for the answer. Nothing is
   asked at any other moment.
3. **Given** data is kept in the browser's own storage, **When** Settings is
   opened, **Then** it says whether the browser has agreed to keep it, and if
   not, that it may delete it when space is low and that exporting keeps a copy.
   It says neither until the answer is known.
4. **Given** data is kept in a folder, or one is still to be chosen, **Then**
   nothing is said about it: the browser can't delete those files.

### User Story 4 - It looks like an app (Priority: P2)

**Acceptance Scenarios**:

1. **Given** the dark theme, chosen by hand or by the device, **Then** the
   status bar and the browser's own controls (date picker, lists, scroll bars)
   are dark; in the light theme they are light.
2. **Given** the theme changes while the app is open, **Then** both follow.
3. **Given** the app is added to a home screen, **Then** it has its own icon,
   on Android, desktop and iPhone.

### Edge Cases

- A browser that can't be asked to keep data, or that fails when asked, counts
  as not having agreed; the app works as before.
- A screen whose content failed to load is still named ("Workout", "Exercise
  detail", "New session"). The folder reconnection and crash screens keep the
  title the page had.
- A theme chosen by hand is stored with the data, so until it is read the
  status bar and controls follow the device.
- The chart's description follows the chosen metric and range; with nothing to
  chart there is neither chart nor description.
- A set with a load and no volume, or the other way round, is named by what it
  shows.
- A chart with one session says so without comparing first and latest.

## Non-Goals *(mandatory)*

- A manual pass with VoiceOver and TalkBack is not replaced by automated
  checks; it stays for a person with those devices.
- A button that only asks the browser to keep the data.
- Other items of issue #75.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each screen sets the page title, and navigating moves focus to the
  screen's title.
- **FR-002**: The app menu is a plain navigation list.
- **FR-003**: Controls listed in US1.4 have a tap area of at least the target
  size; the name of a set's button starts with its visible values and keeps the
  effort; the undo countdown is hidden from assistive technology.
- **FR-004**: The progression chart is named and described; its axis labels meet
  text contrast in both themes.
- **FR-005**: The app requests nothing from another site.
- **FR-006**: Saving a workout and importing ask the browser to keep the data,
  and Settings states the answer for data in the browser's storage.
- **FR-007**: The status bar and native controls follow the theme.
- **FR-008**: The app has an icon of its own, including for the iPhone home
  screen.
- **FR-009**: Screens are checked automatically for accessibility violations in
  both themes, against WCAG 2 levels A and AA, with data, the menu open and a
  dialog open.

### Key Entities

- No stored field is added or changed.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The automated accessibility check finds no violation on any
  screen, in either theme.
- **SC-002**: Opening and using the app makes zero requests to other sites.
- **SC-003**: Every control in US1.4 answers across a 44 × 44 area.

## Assumptions

- The icon is original artwork in the app's own colours: a barbell in the accent
  over the dark ground. It is not in-app imagery (`docs/design.md` §1.2).
- A browser that shows its own non-blocking question when asked to keep data
  shows it after a save. Dismissed, it is asked again at the next one.
- This lifts spec 012's non-goal of serving the typefaces from the app, and the
  part of ADR-0033 that keeps them at Google Fonts.
