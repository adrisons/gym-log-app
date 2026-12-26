# ADR-0037: Insights redesign, stricter records, and a creation date on exercises (schema v6 → v7)

## Status

Accepted.

## Context

The owner asked for a redesigned Insights screen, for records only where an
exercise improved, and for a way to select the exercises created more than a
week ago and never used. The last needs to know when an exercise was created,
which was not stored.

## Decision

1. **Record rule.** A record is the first session to reach the all-time best,
   above an earlier value. Supersedes spec 004 FR-020's ties and first-ever
   sessions. A session with no working sets has no value.
2. **`Exercise.createdAt?: string`** (ISO 8601). Set when an exercise is
   created, including the seed list. Absent means "created before this was
   recorded", treated as old (owner's choice over stamping the upgrade date).
3. **Schema v6 → v7**, with no data rewrite: an exercise without the field is
   valid v7 data, as with ADR-0018. An older build refuses a v7 store.
4. **Insights.** Trained days as bars on top, then one record card per
   exercise (at most 7), progress, plateaus and push/pull balance, each with
   its own card. Consistency moves into the chart card.
5. **Progress by group is removed** for now (FR-9's "per-pattern/group
   progress"). Its code is in the history.
6. **Charts are drawn in-house** (bars and sparklines), with no new dependency.

## Consequences

- `docs/requirements.md` §3.1, FR-8 and FR-9 are updated.
- FR-5's "the app says so when [muscle groups] are missing" has no screen
  until group progress returns.
