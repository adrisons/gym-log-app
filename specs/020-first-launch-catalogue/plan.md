# Implementation Plan: Sample exercises on first launch

**Spec**: [spec.md](./spec.md) · **ADR**: ADR-0047

## Technical context

No new dependency or stored field. One new `StoragePort` method,
`seedCatalogue(samples)`, because only the adapter knows whether it can store
anything yet.

## Constitution check

- I: nothing derived is stored. III: no schema change.
- II: no step added to logging; the first save asks for the folder as before.
- V: the decision lives behind the port; the composition root only offers the
  samples. No screen changes.

## Design

| Piece | Where |
|---|---|
| Port method | `application/ports/storage-port.ts` |
| IndexedDB, in-memory: store if empty, atomically (FR-001) | their adapters, over `changeExercises` |
| Folder: hold the samples, store them with a save (FR-002/006) | `infrastructure/file-system/data-folder.ts` |
| Pass-through | `infrastructure/session-cache-storage.ts` |
| Offer the samples at launch | `presentation/main.tsx` |

In the folder adapter the samples are not queued changes. Reads with no folder
fall back to them, so the unsaved-changes notice stays quiet. The first write
that reaches an empty folder stores them before anything else. A sample equal
to the offered one is not merged into a folder that has its own catalogue, and
one named by a draft or session being written is added first.
