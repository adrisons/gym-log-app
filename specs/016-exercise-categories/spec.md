# Feature Specification: Exercise categories

**Feature Branch**: `claude/adoring-curie-eklwjm`

**Created**: 2026-12-27

**Status**: Implemented — merged to main via PR #77. Spec 018 replaces the text
field, the locked colour, respelling from an exercise's form and the non-goal of
deleting categories.

**Input**: Project owner: remove the "Movement" line from the diary cards and
the data behind it, since there is no way to set it and it is confusing. Let
the user give an exercise a category of their own, with a colour from a fixed
list, in a collapsed "Advanced settings" section of the exercise form, next to
the effort check. Show the category's colour in Exercises, and in the diary a
horizontal bar with the share of each category in the workout (grey for
exercises without one, no bar if none has one). A small text link in Exercises
opens the list of categories, to edit them and go back.

## Context *(mandatory)*

The starting exercises carry a movement pattern (squat, hinge, …) that the
diary shows on each card (FR-6) and Insights sorts into push and pull (FR-9).
No screen ever let the user set it, so their own exercises have none and both
places are incomplete by construction. Targets v1.1.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - No more movement (Priority: P1)

**Independent Test**: log a starting exercise; "Movement" appears nowhere.

**Acceptance Scenarios**:

1. **Given** any workout, **When** the diary is viewed, **Then** no card shows
   a movement pattern.
2. **Given** data stored or exported by an earlier version, **When** it is
   opened or imported, **Then** it works and its movement patterns are ignored.
3. **Given** any data, **When** Insights is viewed, **Then** there is no
   push/pull section.

### User Story 2 - Give an exercise a category (Priority: P1)

**Independent Test**: create an exercise with category "Legs" in blue; its row
in Exercises shows a blue dot and "Legs".

**Acceptance Scenarios**:

1. **Given** the form to create or edit an exercise, **When** it opens, **Then**
   "Advanced settings" is collapsed; expanding it shows the effort check, a
   category field and a colour circle.
2. **Given** the circle, **When** it is tapped, **Then** the predefined colours
   are offered, each with a name for assistive technology; choosing one closes
   the list.
3. **Given** a name that another exercise has as category, in any case or accents,
   **Then** the circle takes that category's colour and says where to change it.
4. **Given** the field is emptied and saved, **Then** the exercise has no
   category.
5. **Given** an exercise with a category, **When** Exercises is viewed, **Then**
   its row shows the colour and the category's name.

### User Story 3 - See what a workout was made of (Priority: P1)

**Independent Test**: log two "Legs", one "Push" and one uncategorised
exercise: the card shows 50% Legs, 25% Push and 25% in grey.

**Acceptance Scenarios**:

1. **Given** a workout with at least one categorised exercise, **Then** its
   card shows a bar with one segment per category, as wide as its share, and
   each name and percentage in words.
2. **Given** some exercises without a category, **Then** their share is the
   last segment, grey, called "No category".
3. **Given** no exercise with a category, **Then** there is no bar.

### User Story 4 - Edit the categories (Priority: P2)

**Independent Test**: from Exercises open Categories, rename one and change its
colour; every exercise and diary card that uses it changes. Go back.

**Acceptance Scenarios**:

1. **Given** Exercises, **When** the small "Categories" link is tapped, **Then**
   the list of categories is shown, each with its colour, name and number of
   exercises, and a back control to Exercises.
2. **Given** a category, **When** its name or colour is saved, **Then** every
   exercise in it changes, all or none.
3. **Given** the name of another category (its own in another spelling is
   fine), **Then** saving is unavailable and
   the form says why.
4. **Given** no categories, **Then** the screen says where to add one.

### Edge Cases

- A category exists while at least one exercise uses it: clearing or deleting
  the last one removes it from the list.
- An exercise repeated within a workout counts once, as in the card's names. A
  reference to a deleted exercise is not counted.
- Percentages are whole numbers that add up to 100.
- Merging two exercises keeps the survivor's category, even if it has none.
- An imported exercise whose category matches, by name, one of an exercise that
  the import doesn't replace takes that spelling and colour: the exception to
  spec 006's "the file wins", so a name never has two colours. If none does, the
  first in the file wins. Restoring a full backup restores its colours.
- Importing a file from before categories over the same exercises removes their
  categories, since an import replaces whole records (spec 006).
- Undoing an exercise edit takes back the category the edit changed, and only
  that: a colour or name given to it since in Categories is kept.
- A form open while another tab changes the same category saves only what was
  changed in it. If the category is gone, it says that it wasn't saved.
- The only exercise of a category can respell or recolour it in its own form.
- A category change shows in past workouts too: they read the catalogue.
- A colour chosen with no name saves no category.
- An exercise added from the logging search has no category until edited.
- Two categories may share a colour; their names tell them apart.

## Non-Goals *(mandatory)*

- A category without exercises, or a page to create or delete categories.
- More than one category per exercise; free colours.
- Categories in Insights, or filtering by them.
- Giving the starting exercises a category.
- Weighing the bar by sets or tonnage.
- Muscle groups: still stored, still not shown.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The movement pattern is removed from the exercise, the starting
  exercises, the diary and the spreadsheet export. Values stored by an earlier
  version stay as they are, also in a JSON export, and are never read.
- **FR-002**: Push/pull balance is removed from Insights, since the movement
  pattern was its only source. Supersedes spec 005 FR-012/013 and that part of
  its FR-015, spec 015 US2.5 and FR-004's last section, and spec 008 US1.4 and
  its part of FR-002. FR-006 replaces the "kind of work" of spec 004 FR-002.
- **FR-003**: An exercise may have one category: a name of 1 to 30 characters,
  trimmed, and a colour from a fixed list of six.
- **FR-004**: Names that differ only in case or accents are the same category.
  A category has one spelling and one colour everywhere: on every save, import
  and undo, an exercise takes those already in use.
- **FR-005**: The form to create and to edit an exercise, on every screen that
  opens it, has a collapsed "Advanced settings" section with the effort check
  and the category. A new category starts on the first colour of the
  list not yet in use, or on the first if all are.
- **FR-006**: Share of a category = distinct exercises of the workout in it /
  distinct exercises of the workout that are in the catalogue, computed on
  read. Segments go from the largest share to the smallest, then by name;
  "No category" last. Rounding gives the remaining points to the largest
  remainders, in that order on a tie. A segment is as wide as its rounded share,
  and never too narrow to see.
- **FR-007**: Renaming or recolouring a category changes all its exercises in
  one atomic write. Every write of FR-004 starts from the exercises as stored at
  that moment, also when another tab has just changed them.
- **FR-008**: The JSON export carries the category; an import where one is
  invalid (blank or over 30 characters once trimmed, or a colour not in the list)
  is rejected before the preview. Stored data with an unknown colour shows it in
  grey; a category without a text name and colour makes the file damaged, as any
  other field does (ADR-0035). The spreadsheet export's movement column
  becomes the category's name.

### Key Entities

- **Exercise**: loses its movement pattern and gains an optional category — a
  change to the persisted schema (ADR-0039).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An exercise gets a category without leaving its form.
- **SC-002**: Every percentage on a card can be read without telling colours
  apart.
- **SC-003**: The six colours can be told apart in both themes, also with
  protanopia or deuteranopia (a difference of at least 8 in OKLab, ×100,
  between any two), and stand out from the ground (3:1).
- **SC-004**: Data from the previous version opens unchanged.

## Assumptions

- "Percentage of each category" counts exercises, as the request words it.
- The form to edit an exercise gets the same section, or existing exercises
  could never have a category.
- The interface stays in English.
