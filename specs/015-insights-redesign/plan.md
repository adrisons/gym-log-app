# Implementation Plan: Insights redesign and unused-exercise cleanup

**Spec**: [spec.md](./spec.md) · **ADR**: ADR-0038

## Technical context

No new dependency. Charts and card lines are small inline SVG/CSS pieces:
the charting library used by the progression screen would add its weight to
Insights and renders nothing under the test DOM.

## Constitution check

- I: chart and cards are recomputed from canonical records; nothing cached.
- II: the logging path is untouched, apart from a creation date on a new
  exercise.
- III / VI: schema v6 → v7 ships with ADR-0038 and tests; every number has a
  rule in the spec. Format change confirmed by the owner.
- V: rules in `application/`, pixels in `presentation/`, tokens only.

## Design

| Piece | Where |
|---|---|
| Record rule (FR-001/002) | `application/progression/progression-series.ts`, `tonnage` value |
| One card per exercise, top 7, trend values, unit | `application/insights/recent-records.ts` |
| Trained-days buckets | `application/insights/training-days.ts` (new) |
| Remove group progress | delete `aggregate-progress.ts` and its test |
| `Exercise.createdAt` | `domain/exercise.ts`, `createExercise`, seed list, import validation, stored shapes, `CURRENT_SCHEMA_VERSION = 7` |
| Unused rule (FR-009) | `application/catalogue/unused-exercises.ts` (new) |
| Screen, cards, chart, sparkline | `presentation/insights/` |
| Back control, layout | `presentation/progression/` (session heading pattern) |
| Message and pre-selection | `presentation/catalogue/`, `design/selection.tsx` |

v6 → v7 rewrites nothing: an exercise without a date is valid v7 data.
