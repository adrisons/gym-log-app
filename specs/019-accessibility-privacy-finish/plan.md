# Implementation Plan: Accessibility, privacy and an installed-app finish

**Spec**: [spec.md](./spec.md) · **ADR**: ADR-0046

## Technical context

New: `@fontsource-variable/manrope` and `/newsreader` (the same typefaces as
before), and `@axe-core/playwright` for tests. No stored field changes.

## Constitution check

- I, III: nothing derived is stored; no schema change.
- II: the request to keep the data is not awaited; logging gains no step.
- IV: the browser's storage manager sits behind `StorageDurabilityPort`.
- V: port and store in `application/`, adapter in `infrastructure/`, wired in
  `main.tsx`; tokens only. No outbound call is added; one is removed.

## Design

| Piece | Where |
|---|---|
| Titles and focus (FR-001) | `presentation/nav/page-title.tsx` |
| Menu, names, tap areas, undo (FR-002/003) | `nav/header-nav.tsx`, `logging/`, `design/base.css` |
| Chart (FR-004) | `presentation/progression/` |
| Typefaces (FR-005) | `main.tsx`, `index.html` |
| Keeping the data (FR-006) | `storage-durability` port, store and adapter; Settings |
| Theme (FR-007) | `presentation/theme.ts`, `design/tokens.css` |
| Icon (FR-008) | `public/`, `scripts/render-icons.mjs` |
| Automated check (FR-009) | `test/e2e/accessibility.spec.ts` |
