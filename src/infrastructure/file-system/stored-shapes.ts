/**
 * The least a stored file must look like to be used: what the screens and
 * the migrations read without checking. Deliberately no stricter, since
 * hiding a real workout over an odd field would be worse than showing it. An
 * import is checked in full (`application/data-transfer/
 * import-validation.ts`).
 */
import {
  DRAFT_FILE,
  EXERCISES_FILE,
  META_FILE,
  PENDING_BULK_WRITE_FILE,
  SESSIONS_DIR,
  SETTINGS_FILE,
} from './layout';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSet(value: unknown): boolean {
  return isRecord(value) && isRecord(value.load) && isRecord(value.volume);
}

function isWorkout(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.dateTime === 'string' &&
    !Number.isNaN(Date.parse(value.dateTime)) &&
    Array.isArray(value.blocks) &&
    value.blocks.every(
      (block) =>
        isRecord(block) &&
        Array.isArray(block.exercises) &&
        block.exercises.every(
          (entry) =>
            isRecord(entry) &&
            Array.isArray(entry.sets) &&
            entry.sets.every(isSet),
        ),
    )
  );
}

function isExercise(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.canonicalName === 'string' &&
    Array.isArray(value.aliases) &&
    value.aliases.every((alias) => typeof alias === 'string')
  );
}

function isMeta(value: unknown): boolean {
  return isRecord(value) && Number.isInteger(value.schemaVersion);
}

/** See `PendingChange` in `bulk-write.ts`. */
function isPendingChange(value: unknown): boolean {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case 'import':
      return (
        isRecord(value.input) &&
        Array.isArray(value.input.sessions) &&
        Array.isArray(value.input.exercises)
      );
    case 'reset':
      return Array.isArray(value.seedExercises);
    case 'delete-before':
      return typeof value.cutoff === 'string';
    case 'catalogue-change':
      return Array.isArray(value.exercises) && Array.isArray(value.sessions);
    default:
      return false;
  }
}

const EXPECTED: Record<string, (value: unknown) => boolean> = {
  [EXERCISES_FILE]: (value) => Array.isArray(value) && value.every(isExercise),
  [DRAFT_FILE]: isWorkout,
  [SETTINGS_FILE]: isRecord,
  [META_FILE]: isMeta,
  [PENDING_BULK_WRITE_FILE]: isPendingChange,
};

/** Whether `value` is usable as what the file at `path` should hold. */
export function isExpectedAt(path: string, value: unknown): boolean {
  if (path.startsWith(`${SESSIONS_DIR}/`)) return isWorkout(value);
  return EXPECTED[path]?.(value) ?? true;
}
