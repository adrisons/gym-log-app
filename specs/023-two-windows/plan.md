# Implementation Plan: Two windows never overwrite each other

**Spec**: [spec.md](./spec.md) · **ADR**: ADR-0050

## Technical context

No new dependency or stored field. The port's writes take what they expect to
replace; `logDraft` saves a workout and removes its draft in one write.

## Constitution check

- I: nothing derived is stored. III: no schema change.
- II: no extra tap or wait on the logging path with one window.
- IV/V: the check is one pure function in `application/`, run by each adapter
  inside its own atomic write.

## Design

| Piece | Where |
|---|---|
| The check (FR-001/002) | `application/stored-changes.ts` |
| Atomic writes | the three adapters, `file-system/data-folder.ts`, the session cache |
| What the form expects (FR-002) | `application/logging/store/persistence.ts`, `draft-slice.ts` |
| Restored exercises (FR-006) | `application/logging/restore-exercises.ts` |
| Past workout (FR-003) | `diary/session-detail-screen.tsx`, `diary/changed-elsewhere-dialog.tsx` |
| Form (FR-003/004) | `logging/save-failure-notice.tsx`, `logging/logging-screen.tsx` |
