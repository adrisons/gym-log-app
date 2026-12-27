# Implementation Plan: Exercise detail

**Branch**: `feat/exercise-detail` | **Date**: 2026-12-26 | **Spec**: [spec.md](spec.md)

## Summary

One new pure function in `application/progression/` decides an exercise's
kind and computes its records, facts and chart metrics. The existing
progression screen renders them. The Exercises rows link to it.

## Technical Context

- Existing stack (`docs/stack.md`); **no new dependency**, no schema change.
- `buildExerciseDetail(sessions, exerciseId, asOf)` returns `unavailable`
  (with its reason) or `available`: kind, metrics, records, facts, and the
  sessions reduced to this exercise's measurable sets in one unit.
- The chart still comes from `buildProgressionSeries`, fed those reduced
  sessions, so records and chart can't disagree (SC-002). Three metrics are
  added to it: `bodyweightLoad`, `bestReps`, `totalReps`. They are **not** in
  its `availableMetrics`, which Insights' recent records iterate, so Insights
  is unchanged.
- The session list keeps the stored sessions, as entered, and takes only its
  record marks from the chart.
- Units come from `weight-unit.ts`, and records are dated by spec 015's rule.
- Back and the opening metric come with the link, as in spec 015 FR-007.
- The screen stays lazy, so the first download doesn't grow (ADR-0032).

## Constitution Check

- I Data: derived on open, nothing stored. PASS.
- II Logging critical path: untouched. PASS.
- III / schema: no persisted field. PASS.
- V Layering: rules in `application/`, screens consume view models. PASS.
- VI Insights: each figure gets its rule in `docs/requirements.md` §5.8;
  fixed templates only. PASS.
- Architecture record: ADR-0040.

## Project Structure

- `src/application/progression/{exercise-detail,progression-series}.ts`
- `src/presentation/progression/{progression-screen,progression-chart,exercise-records}.tsx`, `progression.css`
- `src/presentation/catalogue/exercise-catalogue-screen.tsx`, `catalogue.css`
- `docs/requirements.md`, `docs/decisions/ADR-0040-exercise-detail.md`

`research.md`, `data-model.md` and `contracts/` are not needed: no unknowns,
stored data or external interfaces.
