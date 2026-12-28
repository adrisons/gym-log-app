# ADR-0039: The user's own exercise categories replace the movement pattern (schema v7 → v8)

## Status

Accepted. How a category is chosen, recoloured and deleted: ADR-0041.

## Context

`Exercise.movementPattern` came only with the starting exercises: no screen
could set it. The owner found it confusing in the diary and asked to remove it,
and for a category that the user names and colours.

## Decision

1. **`Exercise.category?: { name, color }`**, stored in the exercise itself.
   There is no category record: a category is the set of exercises that share
   its name (ignoring case and accents). Rejected: a separate entity referenced
   by id, which needs its own storage in every adapter, export section, import
   rules and handling of dangling references, for a two-field value that is
   never used without an exercise.
2. **One name, one colour.** Since each exercise holds a copy, every write
   (create, edit, undo, import, and exercises saved before a data folder was
   chosen) takes the spelling and colour already in use,
   and editing a category rewrites its exercises in one atomic write. The
   storage port gains `changeExercises`, which reads and writes the catalogue in
   one step, since two tabs could otherwise leave one name with two colours.
3. **Colours** are a fixed list of six, stored by name (`blue`, `teal`,
   `orange`, `violet`, `plum`, `green`) so an export stays readable. They were
   chosen by search so that any two can be told apart in both themes, also with
   protanopia or deuteranopia. No yellow, which is the app's accent.
4. **`movementPattern` is removed.** Stored values are left as they are and
   never read, as ADR-0013 did with `rounds`.
5. **Push/pull balance is removed** from Insights: the pattern was its only
   source, and only the starting exercises had one. Its code is in the history.
6. **Schema v7 → v8**, with no data rewrite: an exercise without a category is
   valid v8 data. An older build refuses a v8 store.

## Consequences

- `docs/requirements.md` §3, §5.5, §5.7, FR-5, FR-6, FR-9, FR-12 and D37;
  `docs/design.md` §3.1.
- A category disappears with its last exercise.
- A set's history is untouched: categories are read from the catalogue, so
  changing one changes past workouts' bars too.
