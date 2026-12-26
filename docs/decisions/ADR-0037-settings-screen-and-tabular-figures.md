# ADR-0037: Settings screen in the app's style, tabular figures in controls

- Status: accepted
- Date: 2026-12-26

## Context

Settings still used stacked glass cards, the browser's blue radios and a
native select, unlike the diary and exercises screens (ADR-0033). The size of
the stored data (spec 010) floated unlabelled between two cards. In the diary,
"Select" turns each row into a button, and browsers give buttons proportional
figures, so the day numbers squeezed together.

## Decision

- Settings sections are flat, divided by hairlines, under marked italic
  headings.
- Every choice among a few options is a group of native radios drawn as pills,
  the default unit included.
- The size of the data is a large figure inside the Storage section.
- "Delete old data" is outlined in the danger role; only "Delete everything"
  is filled.
- An empty diary shows today's date, written as its rows write theirs, above
  the line saying there is nothing yet, so the screen is not almost blank.
- Buttons, inputs, selects and text areas use tabular figures.

## Consequences

No change to stored data, requirements or what each setting does.
