# Feature Specification: Insights redesign and unused-exercise cleanup

**Feature Branch**: `claude/gifted-keller-1venxy`

**Created**: 2026-12-26

**Status**: Implemented — merged to main via PR #73

> **Amended by ADR-0052:** Sets have no warm-up or to-failure kind.

**Input**: Project owner: show at most 7 recent records; never create a record
for an exercise that hasn't improved; make a record's detail page follow the
app's design, with a back button; redesign Insights with a chart of trained
days on top and records below as cards of different designs (e.g. an
exercise's progress over time, like a resting-heart-rate tile); remove progress
by group for now; in Exercises, find exercises never used in a session and
created more than a week ago, and offer to select them all.

## Context *(mandatory)*

Insights (spec 005) is a long list of sentences. It shows one "PR" line per
metric, including for sessions with no sets at all, because spec 004 FR-020
counts every session tied for the all-time maximum, even a maximum of zero.
The progression screen those lines open has no way back. The catalogue
collects exercises that were created and never used. Targets v1.1.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Only real records (Priority: P1)

**Independent Test**: log an exercise once, again with the same values, and
once with no sets: no record anywhere. Log it heavier: one record.

**Acceptance Scenarios**:

1. **Given** an exercise logged in only one session, **When** Insights or its
   progression screen is viewed, **Then** nothing is marked as a record.
2. **Given** later sessions that only equal the earlier value, **Then** no
   record is marked.
3. **Given** a session with no working sets, **Then** it has no value for any
   metric: it is neither a record nor a zero on the progression chart.
4. **Given** a session that beats every earlier value, **Then** that session,
   and no later one that ties it, is the record.
5. **Given** more than 7 exercises with a record in the last 30 days, **Then**
   Insights shows the 7 most recent.

### User Story 2 - Insights at a glance (Priority: P1)

**Independent Test**: log a few days, open Insights: a chart of those days,
then record cards.

**Acceptance Scenarios**:

1. **Given** logged sessions, **When** Insights is viewed, **Then** the first
   thing shown is a chart with one bar per day trained over the last month,
   its height the number of sets, and the number of days trained.
2. **Given** the chart, **When** 6M or 1Y is chosen, **Then** bars group by
   week or by month, so they stay readable.
3. **Given** a bar, **When** it is tapped or focused, **Then** its date and
   number of sets are shown.
4. **Given** a record, **Then** its card shows the exercise, the metric, the
   value with its unit, the date, and a line of that metric over the
   exercise's latest sessions, with the record's point filled; tapping it
   opens the progression screen on that metric.
5. **Given** progress, plateau and push/pull results, **Then** each kind has
   its own card design, and none is told by colour alone.
6. **Given** any data, **Then** there is no "progress by group" section.

### User Story 3 - A record's detail page (Priority: P2)

**Acceptance Scenarios**:

1. **Given** the progression screen reached from Insights or from exercise
   search, **When** back is tapped, **Then** that screen is shown again.
2. **Given** the progression screen, **Then** its title, spacing, type sizes
   and colours match the session screen's.
3. **Given** a metric with no values in the range, **Then** a sentence says so
   instead of an empty chart.

### User Story 4 - Clear out unused exercises (Priority: P2)

**Independent Test**: with old unused, new unused and used exercises, open
Exercises and tap the message.

**Acceptance Scenarios**:

1. **Given** exercises never used and created more than 7 days ago, **When**
   Exercises is viewed, **Then** a message under the search says how many and
   offers to select them.
2. **Given** that message, **When** it is tapped, **Then** selection mode
   starts with exactly those selected, the search is cleared, and nothing is
   deleted until the existing Delete and its confirmation.
3. **Given** none, **Then** there is no message.

### Edge Cases

- An exercise in the pending workout draft counts as used.
- An exercise with no creation date (stored before this feature, or imported
  from an older file) counts as older than 7 days.
- An exercise whose only sessions were removed by "delete old data" counts as
  unused; the confirmation still applies.
- A record first reached more than 30 days ago and only tied since is not
  recent.
- A metric with no earlier value (first session at a new fixed load) has no
  record.
- Deleting every exercise leaves an empty catalogue, which the next launch
  fills with the starting exercises, as before.

## Non-Goals *(mandatory)*

- Progress by movement pattern or muscle group: removed for now, not redesigned
  (supersedes spec 005 FR-004/005 and its part of FR-015, spec 008's mention of
  it, and FR-9's card list).
- Editing movement patterns or muscle groups.
- Deleting unused exercises automatically, or any notification about them.
- Showing creation dates, or sorting by them.
- New progression metrics; changes to the §5.4 trend or §5.7 thresholds.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A session holds a personal record for a metric only if it is the
  first session, in date order, to reach the exercise's all-time best, and an
  earlier session has a lower value. Replaces spec 004 FR-020's "ties
  included" and SC-005, on the progression screen, Insights and share images
  (spec 007 FR-008) alike. Loads in lb and kg are converted to the latest unit
  entered before anything is computed, and tonnage counts reps only for an
  exercise with no numeric load.
- **FR-002**: A session with no working sets has no value for any metric;
  tonnage and reps also have none when no working set records reps.
- **FR-003**: Insights shows one record card per exercise: the first of
  estimated 1RM, top load, tonnage, reps at a load whose record is within 30
  days. At most 7, newest first, then by name. Replaces spec 005 FR-007's one
  entry per metric. A card counts the sessions in its line (the latest 10 with
  a value, including the record), and opens the progression screen on its
  metric. Reps at a load means the most recent load, as in spec 004.
- **FR-004**: Insights shows, in order: trained days, records, progress,
  plateaus, push/pull balance. Consistency (spec 005 FR-010/011) is stated
  inside the trained-days card, with its threshold unchanged.
- **FR-005**: The trained-days chart offers 1M (last 30 days, one bar per day),
  6M (last 26 weeks, one per week) and 1Y (last 12 months, one per month). A
  bar is the number of sets recorded, warm-ups included, over all sessions of
  its day, week (starting on the chosen first day of the week) or calendar
  month. "Days trained" follows the chosen range. A day with a session and no
  sets still counts and shows a minimal bar. Tapping a bar only shows its
  figures, and so do previous and next buttons, since bars are too narrow to
  aim at; a separate link opens the diary.
- **FR-006**: Every card keeps spec 005 FR-014/015: fixed wording, period,
  supporting count, and an explanation when a kind has nothing to show.
- **FR-007**: The progression screen has a back control, to the screen it was
  opened from, else Insights.
- **FR-008**: An exercise records when it was created. Absent means "before
  this was recorded".
- **FR-010**: The starting exercises get a creation date like any other.
  Merging keeps the survivor's date. Export and import keep it; an import with
  an invalid one is rejected, and one without it counts as old.
- **FR-011**: The unused-exercises message is a second way into selection,
  beside "Select" (amends ADR-0026).
- **FR-009**: An exercise is unused when no session and no pending draft
  refers to it and it was created more than 7 days ago or has no date.

### Key Entities

- **Exercise**: gains an optional creation date-time — a change to the
  persisted schema (ADR-0038).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: No record is ever shown for a session that didn't beat an
  earlier value.
- **SC-002**: Insights shows at most 7 record cards.
- **SC-003**: Every unused exercise can be selected in one tap.
- **SC-004**: Every screen reachable from Insights can be left by a visible
  control.

## Assumptions

- "A record's detail page" is the exercise progression screen.
- One card per exercise: a single heavier set usually beats three metrics, and
  three cards would crowd the other exercises out of the 7.
- The interface stays in English.

## Addendum (review)

- Weights entered in kg and lb are converted to one unit, without round-off,
  before any trend or record is computed.
- A trend whose start or end is zero or below (assisted loads) has no
  percentage, so no progress or plateau card.
- "Never used" counts workouts dated after today as use.
