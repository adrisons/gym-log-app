# Contract: Logging screen components (`src/presentation/`)

This is the first spec with interactive elements (`docs/testing.md`: "Phase
3 is the first"). Every component below MUST ship all six states from
`docs/testing.md` — rest, hover, pressed, focus-visible, disabled-with-reason,
loading — before it is done (constitution Definition of Done), using design
tokens only (no literal colour/spacing/duration — `docs/development-principles.md`
§5) and verified in both themes and at a narrow (one-handed phone) width
(`docs/design.md` §6). This document enumerates the components and their
FR/state obligations; it does not restate `docs/design.md`/`docs/testing.md`
in full.

Every component consumes only the view models from `data-model.md` and the
use-case functions from `application/logging/` — never a `StoragePort`
type, never a raw `Load`/`Volume` union (`docs/architecture.md`'s
`presentation` row).

| Component | FRs | Notes on state obligations |
|---|---|---|
| `LoggingScreen` (root) | FR-001, FR-024, FR-027, FR-028 | Calls `openLoggingForm` on mount. No loading spinner while it resolves (constitution Principle II, `docs/design.md` §4.4) — the draft, once loaded, is what renders; there is nothing meaningfully "loading" from the user's perspective since the in-memory fake/real adapter both resolve fast enough to not need a spinner state here (contrast with e.g. an eventual large import, which does get one, per §4.4). _(Amended by ADR-0009: the active draft it renders always starts empty; a stored draft is offered via `DraftRecoveryBanner`, below, not auto-loaded.)_ _(ADR-0020: its header carries an **Undo** icon button that undoes the most recent block/exercise/set deletion within the toasts' own 5-second window — disabled, with "nothing to undo" in its label, otherwise; "Log workout" is `position: sticky` at the bottom, hidden while pinned until the user scrolls down and again on scroll up, revealed by keyboard focus; the "Edit tracked fields" editor opens as a modal dialog over the screen.)_ |
| `SessionDateTimeField` | FR-001 | `<input type="datetime-local">` composed with tokens. Disabled state not applicable (always editable). |
| `DraftRecoveryBanner` | FR-024, FR-028 (ADR-0009) | Renders only while a pending draft is offered (`pendingDraft` state). A status region at the top of the screen, not a modal — no `disabled`/`loading` state of its own beyond its two buttons' own states. "Recover" loads the pending draft as the active one; "Discard" removes it from storage. Adding a block, exercise, or set is unavailable (the store itself no-ops these — see `logging-store.ts`) while this banner is showing and unresolved. |
| `LogWorkoutControl` | FR-027 (ADR-0008, ADR-0012) | Always rendered, `disabled` (never removed) while the active draft has no exercise (`draftHasContent`) or a pending-draft banner is unresolved — the same disabled-not-hidden convention `SetConfirmControl`, below, already uses (ADR-0012 supersedes this row's earlier "visible only while..." text). Converts the draft to a Session, resets the screen to a fresh, empty draft, and navigates to the diary on success; this is what the `SessionSavedToast`/`justRegisteredWorkout` acknowledgement is tied to now, not `addSet`. |
| `BlockList` / `BlockCard` | FR-006, FR-007, FR-004, FR-023, FR-2 (`docs/requirements.md`), ADR-0013 | Unnamed block renders its position label (FR-007) — computed by `view-models.ts`, never hardcoded per-component. Delete action shows the 5-second undo (shared `UndoToast`, below), offered through the same secondary-menu affordance as `ExerciseEntryCard`'s and each set's delete action (`docs/design.md` §2). Collapse/expand is local UI state, not persisted, and never affects what the block's own undo restores. Move up/Move down (ADR-0013, this menu only — no inline copy) reorders the block among its session's siblings, mirroring `ExerciseEntryCard`'s own Move up/Move down one level up. No round-count field of any kind (ADR-0008 added one, ADR-0013 removed it again as redundant with each exercise entry's own set count). |
| `ExerciseEntryCard` | FR-002, FR-004 | Reorder handles need a keyboard-operable equivalent (`docs/design.md` §5 — "nothing essential revealed by hover/pointer only"), not just drag. Move up/Move down/Move-to-block are wired identically on both screens that render this component (`LoggingScreen` and `SessionDetailScreen`) — a gap where `SessionDetailScreen` passed no-op handlers here was closed by ADR-0014, not a difference the contract ever intended. |
| `ExerciseSearchField` | FR-002, FR-015, FR-016 | Debounced input calling `searchExercises`; shows most-used/most-recent first with no query (FR-002); "create new exercise" affordance always visible as the last result, never hidden behind a separate mode. |
| `LoadTypePicker` | FR-009 | One control choosing among Weight / Band / Bodyweight / Free text / None; remembers the exercise's default (FR-009). _(Amended by ADR-0006: per-set override is retired — this control edits the exercise's template directly, from the exercise's own menu, not per set; see `docs/requirements.md` FR-3.)_ |
| `WeightLoadInput` | FR-010, FR-026 | Numeric keypad by default; quick-increment buttons (research.md §9) that clamp at 0, never go negative (FR-010) — clamping is itself a visible state (the down-increment button shows disabled-with-reason at 0, not a silent no-op). _(Amended by ADR-0006: the quick-increment buttons are retired — numeric keypad entry only.)_ |
| `BandLoadInput` | FR-011 | Picks from the user's reorderable band-label list; a "manage labels" entry point (add/reorder/remove) is part of this component's contract, not a separate screen, since FR-011 doesn't specify a dedicated settings location and one doesn't exist yet (Non-Goals: Settings/FR-11 out of scope). |
| `BodyweightLoadInput` | FR-014, FR-026 | Signed added/assisted numeric field, −300..+300 clamp (matches domain `createLoad`'s own bound — this component clamps in the UI *and* the domain constructor still rejects out-of-range as defense in depth, per FR-014's own text). |
| `FreeTextLoadInput` | FR-012 | 40-char cap enforced in the input itself (not just on submit — a visible counter or hard stop, so the user isn't surprised at confirm time); autocomplete sourced from `suggestFreeTextLoads`. |
| `VolumeInput` (reps / duration / distance) | FR-008, FR-026 | Reps: a scrollable 1–100 wheel (plus an unset position) in `SetRow`'s stacked form. _(Amended by ADR-0015: for the common Weight+Reps, no-effort case, `SetRow`'s compact single-line layout renders reps as a plain integer keypad field sharing the sets table's own columns instead — every other load/volume/effort combination keeps the wheel unchanged.)_ Duration/distance: numeric keypad, unchanged. Volume must be > 0 — same clamp-and-disabled-reason pattern as load. |
| `EffortPicker` | FR-013 | Scrollable 1–5 wheel (unchanged mechanism); each level's word label (ADR-0003) is shown alongside a graduated success/warning/danger tint (`docs/design.md` §1.2 refinement note) — the tint is decoration on top of the word, never a replacement for it. |
| `SetConfirmControl` | FR-003, FR-019, FR-025 (ADR-0010) | **Retired by ADR-0007, then restored by ADR-0010** — an explicit "Add set"/"Save changes" button again, `disabled` (silently — ADR-0014 removed the status line that used to name exactly what was missing) until the row holds every field the exercise's current template tracks. No per-field auto-commit and no debounce on entry (a wheel step, a quick-increment tap, or fast typing no longer schedules anything on its own — the button is the only trigger); FR-025's short identical-within-1s dedupe still guards the store-level commit itself, for a double-tap. Also drives editing an already-recorded set in place (new capability): same control, labelled "Save changes", gated by the domain minimum (a load or a volume) rather than the fuller per-field rule, since editing starts from an already-valid set. _(ADR-0015: in the compact single-line layout, this renders as a small trailing "+"/checkmark icon button sharing the row's grid, not the full-width labelled button the stacked form uses — same `disabled` gating, no visible-state change. ADR-0019: those compact reps/weight fields are also boxless — the placeholder or value is the tap target, with a hover fill and focus underline — and Enter on Weight confirms a complete set (on Reps it confirms when complete, otherwise moves to the empty field; `enterKeyHint` reads "done"/"next"). iOS shows no Return key on numeric keypads, so there only the keypad's ▲/▼ arrows and the check button apply.)_ |
| `AddSetActions` (`ExerciseSetList`'s closed-state footer) | FR-003, FR-008 (ADR-0019) | Two equal-width buttons side by side: "Add set" (opens the add form) and "Duplicate last set" (shown as "Duplicate last" so it never wraps, accessible name unchanged; records a copy of the entry's last set — load, volume, effort, kind — in one tap via the ordinary `onAddSet`, so FR-025's identical-set dedupe still guards a double-tap). "Duplicate last set" is shown only when the entry has at least one set. |
| `SetSummary` (each already-logged set's row) | FR-003, FR-019 (ADR-0013, ADR-0015) | Renders as a row of a Reps/Duration/Distance + Load table (`docs/design.md` §1.2's ADR-0015 refinement note) — a header row above the list names each column, sourced from the exercise's own `volumeKind`, never hard-coded. _(Amended by ADR-0015: the previous "⋮" `OverflowMenu` offering Edit/Delete is replaced by a bare trailing "×" that only deletes; tapping the row's own value cells opens the same in-place edit form Edit used to, so editing stays reachable with one fewer control per row.)_ An absent column (a `none`-kind load, or a load-only set with no volume) renders empty — never a "—" placeholder (ADR-0012, unchanged). |
| ~~`RepeatLastSetControl`~~ | FR-008, FR-025 | **Retired by ADR-0010.** Existed only because ADR-0007 had no general confirm control to fall back on for a pre-filled-and-untouched row; now that `SetConfirmControl` is back, a pre-filled row is simply already enabled, so confirming an identical repeat (FR-008) is still one tap, on the same control every other set uses. |
| `UndoToast` | FR-004, FR-023 | Shared by block/entry/set deletion. 5-second visible countdown or equivalent (reduced-motion-safe per `docs/design.md` §4.3 — the countdown's *information*, not just its animation, must survive reduced motion, e.g. a numeral alongside any shrinking bar). |
| `ExerciseCataloguePanel` (rename/merge/delete) | FR-017, FR-018, FR-020, FR-022 | Merge confirmation explicitly states "not undoable" in its copy (FR-017/SC-005) — this is the one destructive action on this screen's periphery with no `UndoToast`. Delete-with-history confirmation offers merge as the alternative in the same dialog (FR-018), not a separate flow. |

## Accessibility obligations carried from `docs/requirements.md` §7.4

- Every one of the above is reachable and operable via keyboard alone, not
  only touch/pointer.
- Effort, and any "personal record" style state introduced later, is never
  colour-only — words/icons accompany it (EffortPicker already satisfies
  this by design; no component in this table currently needs a
  colour-only state, but a component review checks this explicitly before
  merge, per `docs/design.md` §8's review checklist).
- Hit targets sized for one-handed, sweaty-hands use, especially
  `SetConfirmControl` and `UndoToast`'s undo action (the quick-increment
  buttons were themselves retired by ADR-0006, above).

## Verification

- Each component ships with a Testing-Library test querying by role/label
  (`docs/testing.md` "How a test is written here"), not by class or test id.
- A shared `test/support/` addition (if one proves necessary — e.g. a
  render-with-providers helper wiring the Zustand store + a fake
  `StoragePort`) goes in `test/support/` per the existing single-location
  rule, not duplicated per test file.
- `test/e2e/shell-smoke.spec.ts` gains (or a new `test/e2e/logging.spec.ts`
  adds) a browser-level smoke path: open the app, log a set, reload, see it
  restored from the draft — proving the optimistic-UI/no-spinner behavior
  and the draft round-trip against the in-memory-fake-backed dev build end
  to end, within this plan's stated scope (research.md §1 — this is still
  against the fake, not a real adapter; the smoke test proves the
  application wiring, not on-device durability).
