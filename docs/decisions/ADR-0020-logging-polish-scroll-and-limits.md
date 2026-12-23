# ADR-0020: Floating "Log workout", header Undo, modal tracked-fields editor, scroll-to-top, workout names in the diary, input limits

## Status

Accepted.

## Context

Another design-review pass, from using the app on a phone, asked for seven
scoped changes, none of which touches the persisted schema:

1. "Log workout" sits at the very end of a long form and is hard to find.
2. The "Edit tracked fields" editor opened as a card inserted at the top of
   the workout, above the content, away from the menu that opened it.
3. A set deleted by mistake could only be undone from an inline toast at
   the bottom of the page, usually out of view.
4. Long lists (diary, exercises) have no quick way back to the top.
5. A workout's name (ADR-0018) was visible only inside its detail screen.
6. Free-entry fields accepted any length/magnitude, so an absurd value
   could break a row's layout.
7. "Duplicate last set" (ADR-0019) wrapped onto two lines beside "Add set".

## Decision

1. **Floating "Log workout".** The button is `position: sticky` at the
   bottom of the logging screen, so it stays in the flow and simply sits at
   the end of the form once that is on screen. While it is *pinned* (the
   end of the form is still below the fold) it is hidden until the user
   scrolls down, slides away again on scroll up, and is also revealed by
   keyboard focus. `useBottomBarVisibility` (`presentation/design/scroll.ts`)
   decides this from the scroll direction and the form's bottom edge.
2. **Tracked-fields editor as a modal.** `ExerciseTemplatePanel` renders in
   the same backdrop + centred dialog shell as `BlockCard`'s rename popup
   (`aria-modal`). Escape, Cancel or a click on the backdrop close it
   without saving; it scrolls internally on a short viewport.
3. **Header Undo.** The logging screen's header gains an Undo icon button
   that undoes the most recent block/exercise/set deletion. It shares the
   toasts' 5-second window (constitution Principle II) — it does not extend
   it — and is disabled, with a stated reason in its label, when nothing is
   undoable. The inline toast remains.
4. **Scroll-to-top.** `ScrollToTopButton` is a floating button on the diary
   and exercises screens. It appears only after a scroll that leaves the
   view away from the top, stays two seconds after the *last* scroll, and
   never shows at the top. It scrolls `.app-shell__content` (the one scroll
   container, `app-shell.css`) smoothly, or instantly under reduced motion.
5. **Workout names in the diary.** `DiarySessionSummary` carries the
   optional `name`; a named card shows it as its bold title with the date
   beneath, an unnamed one keeps the date as its title. Search by exercise
   (FR-6) is unchanged.
6. **Input limits** (`presentation/design/input-limits.ts`) — UI limits
   only, not domain invariants (an older or imported record above a limit
   stays readable and editable): names (workout, block, exercise) 60
   characters; typed weight 999; typed reps 999 (the reps wheel keeps its
   own 1–100 range); typed duration 99,999 s; typed distance 999,999 m. A
   typed number above its limit is capped at it rather than rejected.
   Existing limits (free-text load 40 characters, bodyweight ±300 kg) are
   unchanged.
7. **"Duplicate last".** The visible label is shortened so it cannot wrap;
   the accessible name stays "Duplicate last set".

## Consequences

- `docs/requirements.md` FR-1, FR-3, FR-5 and FR-6 gain parentheticals and
  a D24 entry; `docs/design.md` §1.2 gains a refinement note.
- `specs/001-log-a-session/contracts/logging-screen-components.md` and
  `specs/004-diary-search-progression/` (FR-002 summary, screen contract)
  are amended.
- Header Undo is the logging screen only: the session detail screen is
  explicit-save (ADR-0017), where Discard already covers "undo".
- No schema change and no new dependency.
