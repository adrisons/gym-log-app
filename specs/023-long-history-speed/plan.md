# Implementation Plan: Quick with a long history, a smaller first download

**Spec**: [spec.md](./spec.md) · **ADR**: ADR-0050

## Technical context

No new dependency or stored field. Lazy screens through `lazyScreen`; libraries
in their own file through Vite's code splitting; rows through
`useGrowingCount`.

## Constitution check

- I: grouped points are computed on each render, never stored.
- II: the logging screen stays in the first download.
- V: the grouping rule lives in `application/`; tokens only.

## Design

| Piece | Where |
|---|---|
| Rows in steps (FR-001) | `presentation/progression/progression-list.tsx` |
| Grouped points (FR-002) | `application/progression/chart-points.ts`, `presentation/progression/progression-chart.tsx` |
| Group once (FR-003) | `application/insights/sessions-by-exercise.ts` |
| Lazy screens (FR-004) | `presentation/lazy-screens.tsx`, `presentation/main.tsx`, `vite.config.ts` |
| Limit (FR-005) | `scripts/check-bundle-size.mjs` |
