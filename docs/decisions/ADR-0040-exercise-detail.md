# ADR-0040: The progression screen becomes the exercise's detail

- Status: Accepted
- Date: 2026-12-26
- Amends: ADR-0010 §5 (entry points), spec 004 FR-013, FR-014, FR-016,
  FR-020 and FR-021

## Context

The project owner asked to open an exercise from Exercises and see its
progression, its best marks and, for weight exercises, a fun fact; with reps
or added/assisted load for exercises without a weight, and a clear message
when there is nothing to show (`specs/017-exercise-detail/`). A progression
screen already existed, reachable only from search and Insights.

## Decision

1. **One screen.** The progression screen gains the records and facts; there
   is no second detail view. Its address doesn't change.
2. **The logged sets decide the kind** (weight, bodyweight, reps), not the
   set-entry template, which can change without touching history (ADR-0006).
3. **Bodyweight exercises compare added or assisted load**, never an estimated
   1RM here: body weight isn't tracked (D10), so the estimate would cover only
   the added part.
4. **Records and chart are computed from the same reduced sets**, in one unit,
   so they can't disagree. Top load is the maximum load, not the load of the
   best working set.
5. **Exercises logged only as time or distance show a sentence**, without the
   session list spec 004 gave them.

## Consequences

- Insights keeps its own metrics, including estimated 1RM on added load, so a
  bodyweight record there may have no matching metric in the detail.
- The detail states the best value even when nothing improved on an earlier
  one; the PR mark and Insights still need an improvement (ADR-0038).
- No schema change, no new dependency.
