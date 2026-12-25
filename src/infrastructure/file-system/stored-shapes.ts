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

const isString = (value: unknown) => typeof value === 'string';
const isNumber = (value: unknown) => typeof value === 'number';
const isStrings = (value: unknown) =>
  Array.isArray(value) && value.every(isString);

function isListOf(value: unknown, isItem: (item: unknown) => boolean): boolean {
  return Array.isArray(value) && value.every(isItem);
}

function isOptional(
  value: unknown,
  isValid: (value: unknown) => boolean,
): boolean {
  return value === undefined || isValid(value);
}

/** `label` belongs to the retired `band` load (ADR-0016). */
function isLoad(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.kind) &&
    isOptional(value.text, isString) &&
    isOptional(value.label, isString)
  );
}

/** A set may have a load and no volume (`domain/set.ts`). */
function isSet(value: unknown): boolean {
  return (
    isRecord(value) &&
    isLoad(value.load) &&
    isOptional(value.volume, isRecord) &&
    isOptional(value.effort, isNumber)
  );
}

function isEntry(value: unknown): boolean {
  return (
    isRecord(value) &&
    isOptional(value.notes, isString) &&
    isListOf(value.sets, isSet)
  );
}

function isBlock(value: unknown): boolean {
  return (
    isRecord(value) &&
    isOptional(value.name, isString) &&
    isListOf(value.exercises, isEntry)
  );
}

function isDate(value: unknown): boolean {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function isWorkout(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isDate(value.dateTime) &&
    isOptional(value.name, isString) &&
    isOptional(value.notes, isString) &&
    isOptional(value.overallFeeling, isNumber) &&
    isListOf(value.blocks, isBlock)
  );
}

function isExercise(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.canonicalName) &&
    isStrings(value.aliases) &&
    isOptional(value.movementPattern, isString) &&
    isOptional(value.muscleGroups, isStrings)
  );
}

const isCatalogue = (value: unknown) => isListOf(value, isExercise);

function isMeta(value: unknown): boolean {
  return isRecord(value) && Number.isInteger(value.schemaVersion);
}

/** See `PendingChange` in `bulk-write.ts`. Checked down to each record: it
 * is about to replace good files. */
function isPendingChange(value: unknown): boolean {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case 'import':
      return (
        isMeta(value.input) &&
        isRecord(value.input) &&
        isListOf(value.input.sessions, isWorkout) &&
        isCatalogue(value.input.exercises) &&
        isOptional(value.input.settings, isRecord) &&
        isOptional(value.input.loggingDraft, isWorkout)
      );
    case 'reset':
      return isMeta(value) && isCatalogue(value.seedExercises);
    case 'delete-before':
      return isDate(value.cutoff);
    case 'catalogue-change':
      return (
        isCatalogue(value.exercises) &&
        isListOf(value.sessions, isWorkout) &&
        isOptional(value.draft, isWorkout)
      );
    default:
      return false;
  }
}

const EXPECTED: Record<string, (value: unknown) => boolean> = {
  [EXERCISES_FILE]: isCatalogue,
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
