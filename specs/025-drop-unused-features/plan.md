# Implementation Plan: Drop features that add no value

**Spec**: [spec.md](./spec.md) · **ADR**: ADR-0052

## Technical context

Removal only. No new dependency. Schema v8 → v9 with no rewrite.

## Constitution check

- I: nothing stored is deleted; older data and backups open; newer data is
  refused by older apps.
- II: logging is unchanged.
- III: schema bump, ADR and tests of the v8 data.
- Escalation: the change of persisted format was asked for by the owner.

## Design

| Piece | Where |
|---|---|
| Screen (FR-001) | `presentation/search/` (deleted), `main.tsx`, `lazy-screens.tsx` |
| Fields (FR-003) | `domain/`, `application/`, `infrastructure/file-system/stored-shapes.ts` |
| Version (FR-004) | `application/schema-migration.ts` |
| Columns (FR-005) | `application/data-transfer/tabular-export.ts` |
