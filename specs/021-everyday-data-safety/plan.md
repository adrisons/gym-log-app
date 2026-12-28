# Implementation Plan: Everyday actions never lose data in silence

**Spec**: [spec.md](./spec.md) · **ADR**: ADR-0048

## Technical context

No new dependency or stored field. React Router's data router replaces
`BrowserRouter`: only it can hold a navigation back. `importBulk` takes the
exercises to replace; the folder's journal of unfinished changes carries them.

## Constitution check

- I: nothing derived is stored. III: no schema change.
- II: logging needs no extra tap; the first download grows by 18 kB (ADR-0048).
- V: rules in `application/`, atomic writes in each adapter, tokens only.

## Design

| Piece | Where |
|---|---|
| Date ranges (FR-001) | `application/date-range.ts` |
| Future date notice (FR-002) | `presentation/logging/session-date-time-field.tsx` |
| Ask before leaving (FR-003/004) | `presentation/nav/use-leave-guard.ts`, `presentation/main.tsx` |
| Same-name exercises (FR-005) | `application/data-transfer/duplicate-exercises.ts` |
| Replace and repoint (FR-006) | `application/logging/exercise-references.ts`, `store/form-slice.ts`, the three adapters |
| Preview (FR-005/007) | `presentation/settings/import-flow.tsx` |
| Failed export (FR-008) | `presentation/settings/export-controls.tsx` |
| Failed undo (FR-009) | `presentation/diary/session-detail-screen.tsx` |
| Fields kept (FR-010) | `application/diary/session-editing.ts` |
