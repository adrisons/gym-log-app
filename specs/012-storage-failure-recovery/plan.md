# Implementation Plan: Storage Failure Recovery

**Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md) |
**Decision**: [ADR-0033](../../docs/decisions/ADR-0033-storage-failure-recovery.md)

## Technical Context

No new dependency. The write queue uses the platform's Web Locks, available
wherever the File System Access API is. No canonical shape changes.

## Constitution Check

- **I. Data ownership**: improved. No file is dropped or overwritten unread.
- **II. Logging first**: writes stay optimistic; every notice is
  non-blocking and adds no step.
- **IV/V. Ports and layering**: the port gains one method in domain terms;
  screens only see application stores.

## Design

### Port (`StoragePort`)

| Change | Meaning |
|---|---|
| `StorageStatus.unsavedChanges` | Changes are held only in memory |
| `StorageStatus.unreadableFiles` | Files skipped or set aside |
| `onStorageStatusChange(listener)` | Called when the status may have changed; returns the unsubscribe function |
| `reconfirmFileSystemAccess()` | Also asks for a folder when none was chosen |
| `StorageError.kind: 'unreadable'` | A stored file is damaged |
| `FileExchangePort.pickFile(type, maxBytes)` | Refuses a larger file before reading it |

IndexedDB and the in-memory fake never change status: their
`onStorageStatusChange` is a no-op.

### Folder adapter (`src/infrastructure/file-system/`)

Builds on the modules of spec 011.

- `data-folder.ts`: every operation goes through `read`, `write` or
  `applyAtomically`. A write asks for the folder first (outside the lock, so
  an open dialog blocks nobody), then takes an exclusive lock, finishes a
  pending change, checks the schema and runs. A read takes a shared lock.
- `data-files.ts`: one `DataFiles` interface over the real folder or over
  changes in memory. The same code then serves the time before there is a
  folder, and shows a pending change as finished.
- A change is announced, or resumed, only once every record in it is valid and
  every file it touches can be written.
- `bulk-write.ts`: merge and delete go through the same journal as an import
  (`catalogue-change`).
- A pending change that can never finish is renamed to
  `_set-aside-<time>.json`; an original about to be replaced is copied to
  `<name>.kept-<time>.json`.
- `session-cache-storage.ts` (ADR-0032) forgets its copy when the folder is
  reconnected.

### Application

- `logging-store`: `saveFailure` and `retrySave`. A failed draft write is
  state, not a rejection nobody handles.
- `storage-status-store`: follows the adapter's status by itself and counts
  each time access comes back, so a failed screen can retry.

### Presentation

- `UnsavedWorkoutNotice` keeps a failed save in sight away from the form, and
  in the last-resort error message, where reloading would lose it.
- `errors/`: `useScreenLoad`, `LoadFailed`, `ErrorBoundary`,
  `NotFoundScreen`.
- `storage/`: `StorageNotice` in both shells, `FolderAccessButton` shared by
  the launch gate, the notice and Settings.
