# ADR-0021: One shared style layer, roomier rhythm, two-line diary cards

## Status

Accepted.

## Context

Design-review pass asked by the project owner: the app should breathe more,
with clean spacing and a clearer hierarchy through space and text size; the
style must be defined in one place and be consistent on every screen; diary
cards must not list every exercise; "Discard changes" must be centred.

Values were already tokens, but the components built from them were not:
Logging, Settings and the PWA banners each defined their own button, field
and dialog, and every screen repeated its own padding and gap.

## Decision

1. **One style layer** in `src/presentation/design/`: `tokens.css` holds
   values, `base.css` holds the shared pieces — type hierarchy, screen
   rhythm, header, buttons, fields, cards, lists, dialogs. Feature
   stylesheets add only what is particular to their screen.
2. **Type scale tokens**: screen title > section heading > card title >
   body > secondary > caption.
3. **Layout tokens** for screen padding, card padding, the gap between
   sections and control height (48px).
4. **Button labels are centred by default**; lists of choices (overflow
   menu, search results) stay start-aligned.
5. **Diary cards** show at most two lines of exercise names, then an
   ellipsis. Search by exercise (FR-6) still matches every exercise.

## Consequences

- `docs/design.md` §1.2 and §7, and `docs/requirements.md` (D25), are
  amended.
- A new shared visual piece goes in `base.css`, not in a feature file.
- No schema change and no new dependency.
