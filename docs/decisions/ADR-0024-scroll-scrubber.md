# ADR-0024: Labelled scroll handle and alphabetical exercises

## Status

Accepted. The handle leaves after 0.5 seconds instead of 1.5 (ADR-0041).

## Context

A long diary or exercise list gives no sense of where the reader is, and
reaching an old month means a lot of swiping. The owner asked for the
behaviour of the iPhone Photos app: a label that names the date while
scrolling, and the same for exercises by letter.

## Decision

- Scrolling either list shows a handle on the right edge with a label beside
  it: the month ("December 2026") in the diary, the initial letter in
  exercises. Dragging the handle moves through the whole list. It goes away
  1.5 seconds after the last movement, and is not shown when the list barely
  overflows.
- The Exercises screen lists exercises alphabetically, also while searching,
  so the letters always run in order. "Ñ" has its own letter; accented
  vowels file with the plain ones; other initials file under "#".
- The handle mirrors the native scroll position and duplicates nothing a
  keyboard or screen reader lacks, so it is hidden from assistive technology
  and is not a tab stop.

## Consequences

- One shared component; each row states its own label.
- A search on the Exercises screen no longer puts the closest match first.
- No new dependency, no stored data or schema change.
