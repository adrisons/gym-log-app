# ADR-0050: Grouped chart points, lazy screens and a lower download limit

## Status

Accepted. Amends ADR-0048 (the first-download limit). Implements spec 023.

## Context

Issue #75 found an exercise's progression slow with a long history: one row and
one chart point per workout, all drawn at once (3.6 s with 1,000 workouts and a
4× slower CPU). The first download had grown to 184 kB, with a file over the
build's 500 kB warning.

## Decision

1. **The session list completes in steps**, as the diary does (ADR-0032).
2. **A chart with more than 60 values groups those older than 3 months** by
   month, quarter or year (at most 36 older points), each point being the best
   session of its period.
   The chart says so; records, the list and the chart's spoken description
   still count every session.
3. **The workout, search and exercise screens are loaded on demand**, and
   fetched while the app is idle like the other lazy screens. The libraries go
   in their own file, which an update of the app alone doesn't replace.
4. **The first-download limit goes from 190 to 185 kB.**

## Alternatives considered

- Averaging each period: hides the sessions that matter, and matches no record.
- Grouping every point alike: the latest session could disappear from the chart.
- Grouping by week first: would need the first-day-of-week setting on this
  screen, for little gain over months.
- Loading the storage library only where it is used: the measured download
  would shrink while iPhones fetched the same, one request later.

## Consequences

- No schema change and no computed number changes.
- The first download shrinks little (to 181 kB): most of it is libraries that
  the first screen needs.
- A screen never opened and not yet fetched can't open offline; it says so, as
  the other lazy screens do.
