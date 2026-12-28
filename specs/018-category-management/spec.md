# Feature Specification: Choose, delete and bulk-edit categories

**Feature Branch**: `claude/relaxed-bohr-rmx3wo`

**Created**: 2026-12-28

**Status**: Implemented — merged to main via PR #80

**Input**: Project owner (translated from Spanish): "When I add a category to an
exercise I want to select among the categories already created, and also add a
new one. A category must always have the same colour (a new exercise can't
change the colour just for itself); to change it, a notice must say that it
will change for all the exercises of the category. In an exercise I want the
option to remove its category. In the exercises view I'd like to edit several
selected exercises in bulk, for example to change the category. In the
categories view I want to delete a category from its edit menu, and also from
the bulk select. The scroll indicator should last less (500 ms) so it doesn't
cover the content."

## Context *(mandatory)*

Spec 016 gave each exercise a category, typed in a text field that only
suggests the ones in use, with the colour of a shared one locked. Removing it
means emptying the field, deleting one means clearing every exercise by hand,
and so does moving several exercises to another. Targets v1.1. Extends spec 016
(FR-5) and ADR-0026's selection; nothing stored changes shape.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Choose an exercise's category (Priority: P1)

**Independent Test**: with "Legs" in use, create an exercise, tap "Legs" and
save; its row shows "Legs" in the same colour.

**Acceptance Scenarios**:

1. **Given** the form to create or edit an exercise, **When** "Advanced
   settings" is expanded, **Then** it offers "No category", every category in
   use with its colour, and "New category", with the current one marked.
2. **Given** "New category", **Then** a name and a colour are asked for; while
   the name is blank, saving is unavailable and the form says why.
3. **Given** a new name that is already a category, in any case or accents,
   **Then** the form says so, and the exercise joins it with its colour.
4. **Given** "No category" is saved, **Then** the exercise has none, and the
   others in that category keep it.
5. **Given** a category in use, **When** another colour is chosen for it,
   **Then** a notice says, before saving, that it changes for how many other
   exercises; saving changes them all or none. With no other exercise in it,
   there is no notice.

### User Story 2 - Edit several exercises at once (Priority: P1)

**Independent Test**: select three exercises, tap Edit, choose "Push", save;
the three are in "Push" and nothing else about them changed.

**Acceptance Scenarios**:

1. **Given** selected exercises, **When** Edit is tapped in the dock, **Then** a
   form offers load type, volume kind, effort check and category, each starting
   on "No change".
2. **Given** some fields chosen, **When** saved, **Then** only those change, in
   every selected exercise that still exists or in none, and selection ends.
   The category works as in User Story 1, also its colour; the exercises being
   edited don't count as "other".
3. **Given** nothing chosen, **Then** saving is unavailable.
4. **Given** the save fails, **Then** the form stays open and says so.

### User Story 3 - Delete categories (Priority: P2)

**Independent Test**: delete "Legs" from its edit form; its exercises remain,
without a category, and the diary shows them as such.

**Acceptance Scenarios**:

1. **Given** a category's edit form, **When** Delete is tapped, **Then** a
   confirmation says that its exercises stay, without a category, and that it
   can't be undone.
2. **Given** Categories, **When** Select is tapped, **Then** rows become toggles
   and a dock offers Cancel and Delete, as in Exercises; deleting asks for the
   same confirmation and removes them all or none.
3. **Given** a category's edit form, **When** its name or colour is changed,
   **Then** a notice says how many exercises it changes.

### User Story 4 - A scroll handle that gets out of the way (Priority: P2)

**Independent Test**: scroll the diary and stop; the handle is gone half a
second later.

**Acceptance Scenarios**:

1. **Given** the diary or Exercises, **When** 500 ms pass since the last scroll
   or drag, **Then** the handle and its label are gone.
2. **Given** the handle is held, **Then** it stays.

### Edge Cases

- A recoloured category that is gone by the time of saving, or that the
  exercise left in another tab, saves nothing and says so.
- Undoing an exercise edit from a workout takes back a recolour it made for the
  whole category, unless its colour has changed again since. This widens spec
  016's "and only that".
- Undoing a change of category from a workout gives the exercise its earlier one
  back, even if that category was deleted since; the others stay without it. A
  category or setting changed since, also in bulk, is kept.
- Selected exercises deleted in another tab are skipped without a word, since
  the list shows it; if none is left, the save fails.
- Deleting a category that is already gone, or renamed in another tab, skips it
  and deletes the rest; the list then shows what there is.
- A category whose exercises all get another one, or none, is gone (spec 016).
- A selection that a search hides stays selected, as when deleting.
- A category is respelled in Categories, no longer in the form of its only
  exercise: typing its name there means the category as it is. Replaces that edge case
  of spec 016. Its non-goal of a page to delete categories is lifted too.

## Non-Goals *(mandatory)*

- A category without exercises, or creating one in Categories.
- Renaming or merging in bulk; recolouring several categories at once.
- Undo for a bulk edit or for a deleted category.
- Changing sets already logged: a set-entry template applies to new sets only.
- The timing of the scroll-to-top button.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Every form that sets a category offers those in use, a new one,
  and none. This replaces the suggestions of spec 016 US2, its US2.4 and the
  part of its FR-005 about the text field.
- **FR-002**: A category has one colour for all its exercises. A new category's
  colour never applies to one that already exists. Choosing another colour for
  a category in use changes it in all its exercises, in one atomic write with
  the rest of the form, after a notice in the form. Replaces the locked colour
  of spec 016 US2.3.
- **FR-003**: Several exercises can be edited at once: load type, volume kind,
  effort check and category. What is not chosen stays as it is stored. One
  atomic write.
- **FR-004**: One or several categories can be deleted after one confirmation.
  Their exercises stay, without a category. One atomic write.
- **FR-005**: The scroll handle leaves 500 ms after the last movement, instead
  of 1.5 s (ADR-0024).

### Key Entities

- No stored field is added or changed. A category still is the exercises that
  share its name (ADR-0039).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Giving an exercise an existing category takes no typing.
- **SC-002**: No sequence of edits leaves one category with two colours.
- **SC-003**: Moving any number of exercises to a category takes one save.

## Assumptions

- The notice is text in the form, next to the colour and before saving, not a
  second dialog: nothing is changed until Save.
- "For example to change the category" means that the other settings of an
  exercise that make sense for several can be changed too.
- Deleting a category asks for confirmation rather than offering undo, as
  deleting exercises does.
