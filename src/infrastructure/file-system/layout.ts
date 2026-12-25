/**
 * File path/name helpers for `FileSystemStorageAdapter` (spec 003
 * data-model.md "File System Access — file map"). Pure — no filesystem
 * access here, only the naming convention every read/write agrees on.
 */
import type { SessionId } from '../../domain/ids';

export const SESSIONS_DIR = 'sessions';
export const EXERCISES_FILE = 'exercises.json';
export const DRAFT_FILE = 'draft.json';
export const SETTINGS_FILE = 'settings.json';
export const META_FILE = '_meta.json';
/** Write-ahead journal for every change that touches several files (spec 006
 * research.md §2, ADR-0031). Present only while such an
 * operation is in flight; its presence on the next launch means the prior
 * attempt was interrupted and needs replaying. */
export const PENDING_BULK_WRITE_FILE = '_pending-bulk-write.json';

/** `sessions/<id>.json` — one file per Session (data-model.md's rationale: individually legible, dated training records). */
export function sessionFileName(id: SessionId): string {
  return `${id}.json`;
}

/** Path of a Session's file, relative to the data folder. */
export function sessionPath(id: SessionId): string {
  return `${SESSIONS_DIR}/${sessionFileName(id)}`;
}

/** Safe in a file name on every platform: no ":" or ".". */
function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

/** Where a pending change that can't be finished goes (ADR-0031). */
export function setAsideFileName(): string {
  return `_set-aside-${timestamp()}.json`;
}

/** Where the damaged original goes before a new save replaces it. */
export function unreadableCopyName(path: string): string {
  return path.replace(/\.json$/, `.unreadable-${timestamp()}.json`);
}
