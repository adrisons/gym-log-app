# ADR-0019: Session-detail header menu; boxless keyboard-driven set fields; "Add set" + "Duplicate last set"

## Status

Accepted.

## Context

A design-review pass over the session detail screen, driven by phone
screenshots, asked for three scoped changes:

1. The app menu (hamburger) in the header is noise on a screen whose own
   actions matter more; the header should instead offer a "⋮" menu to
   rename or delete the workout.
2. The compact add-set row (ADR-0015) rendered the Reps and Weight fields
   as bordered boxes that were cramped and overlapped on a narrow phone.
   The fields should read as table cells — tap the placeholder or the
   entered value to edit — and the phone keyboard should drive the form,
   not only the check button.
3. Under an exercise's sets, the single full-width "Add set" button should
   become two side-by-side buttons: add a new set, and duplicate the last
   one.

## Decision

### 1. Header: the "⋮" workout menu replaces the app menu on this screen

`useScreenHeaderActions` (`presentation/nav/screen-title.tsx`) lets a
screen take over the header's right-hand side. While
`SessionDetailScreen` is mounted, `HeaderNav` omits the hamburger and its
dropdown, keeps the back arrow and title (ADR-0014), and renders an empty
slot the screen portals its own `SessionActionsMenu` into. The slot is a
portal target, not a ReactNode held in context, to avoid a re-register loop
(see the hook's comment). The app menu returns the moment the screen
unmounts; every other screen is unaffected.

`SessionActionsMenu` is the shared `OverflowMenu` ("⋮") with two items:

- **Rename workout** — the same small popup dialog `BlockCard`'s rename
  uses; Enter saves, Escape/Cancel discard, a blank name clears it
  (ADR-0018). A local edit, persisted by "Save session" (ADR-0017). The
  name becomes the header title.
- **Delete workout** — asks `window.confirm` (the screen's existing
  confirmation idiom), then deletes through `deleteSessionsWithUndo`'s
  storage path and returns to the diary. There is no undo window: the
  confirmation stands in for it, since after-the-fact editing is a
  deliberate action (ADR-0017). A failed delete shows an alert and keeps
  the screen open.

### 2. Boxless compact set fields; the keyboard confirms

In `SetRow`'s compact (Weight + Reps, no effort) layout, the Reps and
Weight `<input>`s lose their border, fill and centred text: they are
left-aligned under the table's own column headers, with a faint fill on
hover and an accent underline while focused, so the placeholder or the
value itself is the tap target. The trailing check/cancel pair stays for
touch users.

The keyboard drives the form: Enter on Weight confirms once the set is
complete; Enter on Reps confirms when complete, otherwise moves to the
still-empty field (and Enter on Weight with Reps empty goes back to
Reps). `enterKeyHint` reads "done" once the set is complete and "next"
before. Every other load/volume/effort combination keeps its stacked form
unchanged.

Platform note: iOS Safari shows no Return key on a numeric/decimal keypad,
so there Enter is unavailable; the keyboard's own ▲/▼ accessory arrows
move between Reps and Weight, and the check button confirms.

### 3. "Add set" and "Duplicate last set" side by side

`ExerciseSetList`'s closed-state footer is two equal-width buttons. "Add
set" opens the form as before. "Duplicate last set" records a copy of the
entry's last set (load, volume, effort and kind) in one tap, through the
same `onAddSet` path as a typed set — so the FR-025 short identical-set
dedupe still guards an accidental double-tap. It is shown only once there
is a set to copy.

## Consequences

- `docs/requirements.md` FR-3 and the session-detail bullet gain
  parentheticals pointing here; `docs/design.md` §1.2 gains a refinement
  note.
- `specs/001-log-a-session/contracts/logging-screen-components.md` and
  `specs/004-diary-search-progression/` (FR-005, screen contract) are
  amended accordingly.
- Both screens that use `ExerciseSetList` (logging and session detail) get
  the two-button footer and the boxless row.
- No schema change here; the one persisted-shape change this screen needs
  (the workout name) is ADR-0018.
