# Feature Specification: Exercise detail with records and fun facts

**Feature Branch**: `feat/exercise-detail`

**Created**: 2026-12-26

**Status**: Implemented — PR #79

> **Amended by ADR-0052:** Sets have no warm-up or to-failure kind, so every set with volume counts.

**Input**: User description (translated from Spanish): "See an exercise's
progression. From the exercises view, open each exercise's detail, which
shows, only if there is data, a chart of its progression and a couple of
insights: heaviest weight lifted and 1RM for strength exercises. For
exercises without weight, look at the number of reps; for bodyweight
exercises, the best mark with the most added or least subtracted weight.
Otherwise say that the detail isn't available for this exercise. For weight
exercises, also show a fun insight (e.g. 'in the last month you lifted
900 kg in squat', or 'you've done 257 squats')."

## Context *(mandatory)*

FR-8 (spec 004) already gives each exercise a progression screen with a
chart and a session list, but the Exercises screen, where the user looks for
an exercise, doesn't lead to it, and the screen never states the user's best
marks in words. This feature turns that screen into the exercise's detail:
reachable from Exercises, opening with its records and, for weight
exercises, two facts about accumulated work. It also makes it say so when an
exercise has nothing measurable, instead of drawing an empty or meaningless
chart. It extends FR-8, targets v1.1 of `docs/requirements.md` §9 (which already
lists extra progression metrics), and changes nothing that is stored.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Open an exercise and see how it is going (Priority: P1)

From Exercises, the user taps an exercise and sees its records and its
progression chart.

**Why this priority**: it is the request; the rest refines what is shown.

**Independent Test**: log a weight exercise in two sessions, open it from
Exercises, and check both records and the chart.

**Acceptance Scenarios**:

1. **Given** the Exercises screen, **When** the user chooses an exercise's
   name, **Then** its detail opens, titled with that name, and Back returns
   to Exercises. "Manage" still opens the edit form.
2. **Given** working sets of 100 kg × 3 and 90 kg × 8, **When** the detail
   opens, **Then** it shows "Heaviest weight" 100 kg (3 reps) and
   "Estimated 1RM" 114 kg (from 90 kg × 8), each with its date.
3. **Given** weight sets that all have more than 12 reps, **When** the
   detail opens, **Then** the heaviest weight is shown, no estimated 1RM is,
   and one sentence says why.

---

### User Story 2 - Measure exercises without a weight (Priority: P1)

**Why this priority**: a kilogram chart is meaningless for push-ups or
assisted pull-ups, which are common entries.

**Independent Test**: open one exercise of each kind and check its records.

**Acceptance Scenarios**:

1. **Given** push-ups logged as bodyweight with nothing added, in sets of 12
   and 15 in one session, **When** the detail opens, **Then** it shows "Most
   reps in a set" 15 and "Most reps in a session" 27, and the chart plots
   reps.
2. **Given** pull-ups at −20 kg and later −10 kg, **When** the detail opens,
   **Then** the best load is −10 kg and is labelled as the least assistance.
3. **Given** pull-ups at −10 kg, at bodyweight alone, and at +5 kg, **When**
   the detail opens, **Then** the best load is +5 kg, labelled as the most
   added weight. Without the +5 kg set, it is bodyweight alone.

---

### User Story 3 - Enjoy the accumulated work (Priority: P2)

**Why this priority**: pleasant, but not needed to read the progression.

**Independent Test**: log weight sets inside and outside the last 30 days
and check both sentences.

**Acceptance Scenarios**:

1. **Given** 900 kg of tonnage in Squat in the last 30 days, **When** the
   detail opens, **Then** it says "You've lifted 900 kg in Squat in the last
   30 days."
2. **Given** 257 reps of Squat in total, **When** the detail opens, **Then**
   it says "You've done 257 reps of Squat so far."
3. **Given** no session in the last 30 days, **When** the detail opens,
   **Then** only the second sentence appears.

---

### User Story 4 - Know when there is nothing to show (Priority: P2)

**Why this priority**: honesty (`docs/design.md` §1) over an empty chart.

**Independent Test**: open an exercise never logged, and a plank.

**Acceptance Scenarios**:

1. **Given** an exercise with no working set, **When** its detail opens,
   **Then** it says the detail isn't available yet and that logging a set
   will fill it, with no chart, record, fact or list.
2. **Given** an exercise logged only as time or distance with no load,
   **When** its detail opens, **Then** it says the detail isn't available for
   this exercise and which data it needs.

### Edge Cases

- Warm-up sets never count, as in FR-8.
- The same record reached more than once: the date shown is the first time.
  Within that session, the set with more reps is shown.
- History of several kinds (weight one month, bodyweight the next): the most
  recent session with a measurable set decides the kind, weight before
  bodyweight before reps if that session mixes them; records, tonnage and
  chart then use only sets of that kind. Total reps counts every working set,
  and the session list keeps every session.
- kg and lb in one history: compared as the same quantity, and shown in the
  unit of the most recent weight set. The list shows each set as entered.
- One session: the chart shows one point.
- A range with no value for the chosen metric: the chart is replaced by a sentence; the range
  selector stays.
- A weight set measured in time (a loaded carry) counts for heaviest weight,
  but not for estimated 1RM, tonnage or reps.
- A weight of 0 counts as no weight.
- A record whose data is missing (added-load holds measured in time have no
  reps) is left out, and so is a chart metric with no value.
- An address for an exercise that no longer exists: the "not available"
  message.

## Non-Goals *(mandatory)*

- Time or distance progression (planks, swimming): D8 and its own spec.
- Body weight in the bodyweight figures: never tracked (D10), so no estimated
  1RM, tonnage or reps at a fixed load is offered for bodyweight exercises
  here. Insights' cards keep their own metrics (spec 005).
- Facts for exercises without weight, comparisons with objects, streaks or
  praise: `docs/design.md` §1.1.
- New cards on Insights.
- Excluding an exercise from progression: spec 008, when built, decides
  whether these records are hidden too.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Every exercise on the Exercises screen MUST open its detail
  from its name, except in selection mode. "Manage" MUST stay a separate
  control.
- **FR-002**: The detail MUST be the FR-8 progression screen (one screen, not
  two), and Back MUST return to the screen it was opened from, or to
  Insights when that is unknown (spec 015 FR-007).
- **FR-003**: The kind of an exercise MUST come from its logged working sets,
  not its set-entry template: *weight* (a weight load), *bodyweight* (a
  bodyweight load, when at least one working set in the history has added or
  assisted load), *reps* (any other set counted in reps), or none.
- **FR-004**: Weight: MUST show the heaviest weight with its reps, and the
  highest estimated 1RM (§5.2) with the set it comes from. The chart offers
  FR-8's four metrics, except those with no value. Without an eligible set,
  FR-8's sentence replaces the estimate.
- **FR-005**: Bodyweight: MUST show the best load, where added beats
  bodyweight alone, which beats assisted, and less assistance beats more; and
  the most reps in a set. The chart offers both, bodyweight alone counting
  as 0.
- **FR-006**: Reps: MUST show the most reps in a set and in a session. The
  chart offers both.
- **FR-007**: Each record MUST show the date it was first reached.
- **FR-008**: Weight exercises MUST show, as fixed templates, the tonnage
  (§5.3) of the last 30 days (30 × 24 hours up to now; later-dated sessions
  don't count), and the reps of every working set ever. Each is omitted when
  zero.
- **FR-009**: Without a kind, the detail MUST show only a message, which
  distinguishes "no working set yet" from "not measurable". This replaces
  spec 004's session list for those exercises, at the owner's request.
- **FR-010**: Everything here MUST be computed from the stored sessions when
  the screen opens; nothing new is stored.

## Success Criteria *(mandatory)*

- **SC-001**: From Exercises, an exercise's records are one tap away.
- **SC-002**: Every record equals the highest point of its chart metric over
  "All".
- **SC-003**: No exercise shows an empty chart or a record of zero.
- **SC-004**: Usable by keyboard alone, at 320 px, in both themes.

## Assumptions

- "1PR" in the request is the estimated 1RM the app already defines (§5.2):
  a real single would just repeat the heaviest weight.
- "Last month" is the trailing 30 days, as in the recent-records card.
- "Only if there is data" needs one working set; the §5.7 thresholds are for
  trends, and a record or a total is not a trend.
- The facts name the exercise as the user wrote it ("257 reps of Squat"),
  since a plural can't be formed reliably from free text.
