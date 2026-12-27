# Implementation Plan: Exercise categories

**Spec**: [spec.md](./spec.md) · **ADR**: ADR-0039

## Technical context

No new dependency. One new storage method, `changeExercises`: a change starts
from the catalogue as stored at that moment, so another tab can't slip between
the read and the write. It writes several exercises or none, and waits in memory
when no folder was chosen yet, as saving one exercise does.

## Constitution check

- I: the bar and the list of categories are computed on read; nothing cached.
- II: the logging path is untouched.
- III / VI: schema v7 → v8 ships with ADR-0039 and tests; the percentages have a
  rule in the spec.
- V: rules in `application/`, pixels in `presentation/`, tokens only.

## Design

| Piece | Where |
|---|---|
| Category value, colours | `domain/exercise-category.ts`, `domain/exercise.ts` |
| List, settle, edit (FR-004/007) | `application/catalogue/categories.ts` |
| Shares (FR-006) | `application/diary/category-shares.ts` |
| Create, edit, undo | `application/logging/use-cases.ts`, `logging-store.ts` |
| Export, import, stored shapes | `application/data-transfer/`, `infrastructure/file-system/` |
| Dot, bar, input, list screen | `presentation/category/` |
| Advanced settings | `presentation/logging/exercise-template-fields.tsx` |
| Remove push/pull | `application/insights/`, `presentation/insights/` |

v7 → v8 rewrites nothing: an exercise without a category is valid v8 data.
