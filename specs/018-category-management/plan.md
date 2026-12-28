# Implementation Plan: Choose, delete and bulk-edit categories

**Spec**: [spec.md](./spec.md) · **ADR**: ADR-0041

## Technical context

No new dependency, storage method or stored field. Every write goes through
`changeExercises`, which already stores several exercises or none.

## Constitution check

- I: nothing derived is stored. III: no schema change.
- II: the logging path is untouched; the category sits in the exercise's form.
- V: rules in `application/`, pixels in `presentation/`, tokens only.

## Design

| Piece | Where |
|---|---|
| Change, recolour and delete a category (FR-002/004) | `application/catalogue/categories.ts` |
| Edit several, undo a recolour (FR-002/003) | `application/logging/use-cases.ts`, `logging-store.ts` |
| Picker (FR-001) | `presentation/category/category-picker.tsx` |
| Bulk form | `presentation/catalogue/edit-exercises-panel.tsx` |
| Dock's Edit | `presentation/design/selection.tsx` |
| Delete and select categories | `presentation/category/categories-screen.tsx` |
| Handle (FR-005) | `presentation/design/scroll-scrubber.tsx` |
