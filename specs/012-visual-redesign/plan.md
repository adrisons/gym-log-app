# Implementation Plan: "Pizarra" visual redesign

**Branch**: `redesign-pizarra` | **Date**: 2026-12-26 | **Spec**: [spec.md](spec.md)

## Summary

Presentation-only change. New token values, one new typeface pair, and
adjusted shared and screen stylesheets. Markup changes are limited to what
CSS cannot do: the diary weekday, the selection count, button modifiers.

## Technical Context

- Existing stack (`docs/stack.md`); **no new dependency**.
- Fonts: Manrope and Newsreader from Google Fonts, replacing Geist and
  JetBrains Mono (CSP already allows that origin).
- Slate texture: a static SVG turbulence filter as a data URI in
  `tokens.css`, rasterised once by the browser; `img-src data:` is already
  allowed. No asset request, works offline.
- Set numbers: CSS counters, so they renumber with no state.
- Selection state, undo and delete use cases are untouched.

## Palette (token values)

| Role | Light | Dark |
|---|---|---|
| canvas | `#eef4f4` | `#0a0c12` |
| surface / raised | `#ffffff` / `#ffffff` | `#12151d` / `#1a1e28` |
| foreground / muted / subtle | `#141414` / `#45504f` / `#5f6b6a` | `#ffffff` / `#cde1e1` / `#8fa3a6` |
| accent (text, lines) | `#141414` | `#dcff00` |
| accent fill / its text | `#dcff00` / `#141414` | `#dcff00` / `#141414` |
| accent mark (behind accent text) | `#dcff00` | none |
| selected fill / text / muted | `#232323` / `#ffffff` / `#cde1e1` | `#dcff00` / `#141414` / `#3a4200` |

## Constitution Check

- I Data, IV Ports, VI Insights: not touched.
- II Logging critical path: same taps; texture and fonts add no blocking
  step (`display=swap`). PASS.
- V Layering / tokens: every value is a token; colour-literal check stays. PASS.
- Escalation (vendor choice): typefaces chosen by the owner. PASS.
- Architecture record: ADR-0033.

## Project Structure

`src/presentation/design/{tokens.css,tokens.ts,base.css}`, the screen
stylesheets beside their components, `index.html`, `vite.config.ts`,
`docs/{design.md,requirements.md,decisions/ADR-0033-*.md}`.

`research.md`, `data-model.md` and `contracts/` are not needed: no unknowns,
data or interfaces change.
