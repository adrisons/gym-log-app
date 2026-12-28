# ADR-0046: Every workout in sight, a question before leaving, and imports without duplicates

## Status

Accepted. Amends ADR-0005 (sample exercises on import), ADR-0014 (the back
arrow) and ADR-0032 (the first-download limit). Implements spec 020.

## Context

Issue #75 found four ways to lose or duplicate data in silence. "All stored
data" ended today, so a workout dated later vanished. The question about
unsaved edits hung from the header's arrow only: React Router's `BrowserRouter`
can't hold back the browser's own back button. Each install gives its sample
exercises new identifiers, so a backup restored elsewhere doubled them.

## Decision

1. **"All stored data" has no end date.** Insights and the progression still
   stop at the current moment. A future date gets a notice, not a refusal.
2. **The app uses React Router's data router**, whose `useBlocker` covers
   links, the back button and the back gesture. `beforeunload` covers a reload.
   Edits are asked about, not kept on the device.
3. **An import replaces same-name exercises that were never used here**, and
   offers to merge the used ones. Each adapter does it in the import's own
   atomic write, on what is stored at that moment.
4. **The first-download limit goes from 165 to 190 kB.** The data router takes
   it from 163 to 182 kB.

## Alternatives considered

- Keeping `BrowserRouter` and handling `popstate` by hand: smaller, but it means
  undoing a navigation that already happened, which browsers do differently.
- Fixed identifiers for the sample exercises: doesn't help the installs that
  already have random ones, nor exercises the user made on both devices.

## Consequences

- No schema change. In a data folder, the journal of an unfinished import may
  carry the exercises to replace. An older version of the app ignores them and
  leaves both exercises, never a workout without its own.
- The first visit downloads 18 kB more; later ones read it from the device.
