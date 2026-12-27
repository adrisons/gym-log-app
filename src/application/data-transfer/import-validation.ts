/**
 * Parses and validates a candidate import file's raw text (spec 006
 * FR-013/014): rejects unparseable JSON, a missing/wrong `format`
 * discriminant, a `schemaVersion` newer than this app understands, and a
 * structurally invalid same-version file — every rejection returns a
 * result, never throws past the caller, and nothing is written for any of
 * them (FR-014's "before any preview is shown").
 *
 * Validates every nested Session/Block/ExerciseEntry/Set and Exercise
 * shape, not just the top-level arrays (a file
 * like `{ sessions: [{}] }` previously passed this check and only failed
 * later, inside `prepareImport`, at `session.blocks.map`, well past the
 * point FR-014 requires rejection). Everything a record is later used for
 * is checked too (spec 014 FR-008): an id becomes a file name, a date is
 * sorted and compared, and a number ends up in a chart.
 */
import { EXPORT_FORMAT, type ExportFile } from './export-file';
import {
  isCategoryColor,
  MAX_CATEGORY_NAME_LENGTH,
} from '@/domain/exercise-category';
import { CURRENT_SCHEMA_VERSION } from '@/application/schema-migration';
import { haveUniqueDraftIds, haveUniqueIds } from '@/application/unique-ids';
import type { LoggingDraft } from '@/application/ports/logging-draft';

export type ImportValidationResult =
  { ok: true; file: ExportFile } | { ok: false; message: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

// 'band' is no longer a live `Load` kind (ADR-0016) but stays accepted here
// so a pre-v5 export still passes structural validation — `apply-import.ts`
// migrates any such value to `freeText` the same way already-stored data is
// migrated, rather than this layer hard-rejecting an otherwise-valid file.
const LOAD_TYPES = new Set([
  'weight',
  'band',
  'bodyweight',
  'freeText',
  'none',
]);
const VOLUME_KINDS = new Set(['reps', 'duration', 'distance']);
const SET_KINDS = new Set(['warmUp', 'working', 'toFailure']);
const BLOCK_TYPES = new Set(['straightSets', 'superset', 'circuit']);
const THEMES = new Set(['light', 'dark', 'system']);
const UNITS = new Set(['kg', 'lb']);
const FIRST_DAYS = new Set(['monday', 'sunday']);

/** Letters, digits, ".", "-" and "_": safe in a file name everywhere. */
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
/** Windows can't have a file with the name of a device, whatever follows. */
const DEVICE_NAME = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/** An exercise's id is never a file name, and earlier versions imported any
 * text, so their exports may hold it. */
function isValidId(value: unknown): boolean {
  return typeof value === 'string' && value !== '';
}

/** A session's id is its file name. */
function isValidWorkoutId(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    FILE_NAME.test(value) &&
    !DEVICE_NAME.test(value)
  );
}

/** Some folders take "A" and "a" for the same file. */
function haveUniqueFileNames(sessions: { id: string }[]): boolean {
  return haveUniqueIds(sessions.map(({ id }) => ({ id: id.toLowerCase() })));
}

/** `Date` turns 31 February into 3 March instead of refusing it. */
function isRealDay(day: string): boolean {
  const date = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}

/** The form this app writes, `undefined` if it has none. Dates are compared
 * as text, so every one must have the same length and time zone. */
function toStoredDateTime(value: unknown): string | undefined {
  if (typeof value !== 'string' || !isRealDay(value.slice(0, 10))) {
    return undefined;
  }
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return undefined;
  const iso = instant.toISOString();
  return /^\d{4}-/.test(iso) ? iso : undefined;
}

function withStoredDateTime<T extends { dateTime: string }>(workout: T): T {
  return {
    ...workout,
    dateTime: toStoredDateTime(workout.dateTime) ?? workout.dateTime,
  };
}

/** `JSON.parse` turns `1e999` into Infinity, so finite is not a given. */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isOptional(
  value: unknown,
  isValid: (value: unknown) => boolean,
): boolean {
  return value === undefined || isValid(value);
}

const isString = (value: unknown): boolean => typeof value === 'string';

function isIntegerWithin(value: unknown, min: number, max: number): boolean {
  return (
    Number.isInteger(value) && Number(value) >= min && Number(value) <= max
  );
}

function isValidEffort(value: unknown): boolean {
  return isIntegerWithin(value, 1, 5);
}

/** Accepts what `domain/load.ts`'s `createLoad` does, plus the retired
 * `band`. */
function isValidLoad(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  switch (value.kind) {
    case 'weight':
      return isFiniteNumber(value.value) && UNITS.has(value.unit as string);
    case 'bodyweight':
      return isOptional(
        value.addedOrAssistedKg,
        (kg) => isFiniteNumber(kg) && Math.abs(kg) <= 300,
      );
    case 'freeText':
      return isString(value.text);
    case 'band':
      return isString(value.label);
    default:
      return value.kind === 'none';
  }
}

/** Accepts what `domain/volume.ts`'s `createVolume` does. */
function isValidVolume(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  switch (value.kind) {
    case 'reps':
      return isIntegerWithin(value.count, 1, Number.MAX_SAFE_INTEGER);
    case 'duration':
      return isFiniteNumber(value.seconds);
    case 'distance':
      return isFiniteNumber(value.metres);
    default:
      return false;
  }
}

function isValidSet(value: unknown): boolean {
  return (
    isPlainObject(value) &&
    isValidLoad(value.load) &&
    isOptional(value.volume, isValidVolume) &&
    // `createSet` refuses a set with neither.
    (value.volume !== undefined ||
      (value.load as { kind: unknown }).kind !== 'none') &&
    isOptional(value.effort, isValidEffort) &&
    SET_KINDS.has(value.setKind as string) &&
    typeof value.completed === 'boolean'
  );
}

function isValidExerciseEntry(value: unknown): boolean {
  return (
    isPlainObject(value) &&
    isValidId(value.exerciseId) &&
    isString(value.notes) &&
    Array.isArray(value.sets) &&
    value.sets.every(isValidSet)
  );
}

function isValidBlock(value: unknown): boolean {
  return (
    isPlainObject(value) &&
    isOptional(value.name, isString) &&
    BLOCK_TYPES.has(value.type as string) &&
    Array.isArray(value.exercises) &&
    value.exercises.every(isValidExerciseEntry)
  );
}

/** What a Session and the in-progress draft have in common. `name` is
 * absent on every pre-v6 export (ADR-0018). */
function isValidWorkout(value: unknown): value is Record<string, unknown> {
  return (
    isPlainObject(value) &&
    isValidWorkoutId(value.id) &&
    toStoredDateTime(value.dateTime) !== undefined &&
    isString(value.notes) &&
    isOptional(value.name, isString) &&
    isOptional(value.overallFeeling, isValidEffort) &&
    isOptional(value.durationSeconds, isFiniteNumber) &&
    Array.isArray(value.blocks) &&
    value.blocks.every(isValidBlock)
  );
}

function isValidCategory(value: unknown): boolean {
  if (!isPlainObject(value) || typeof value.name !== 'string') return false;
  const { length } = value.name.trim();
  return (
    length > 0 &&
    length <= MAX_CATEGORY_NAME_LENGTH &&
    isCategoryColor(value.color)
  );
}

function isValidExercise(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  if (!isValidId(value.id)) return false;
  if (typeof value.canonicalName !== 'string') return false;
  if (!isStringArray(value.aliases)) return false;
  if (!isOptional(value.category, isValidCategory)) return false;
  if (!isOptional(value.muscleGroups, isStringArray)) return false;
  if (
    !isOptional(value.createdAt, (at) => toStoredDateTime(at) !== undefined)
  ) {
    return false;
  }
  if (!LOAD_TYPES.has(value.defaultLoadType as string)) return false;
  // defaultVolumeKind/trackEffort are legitimately absent on a pre-v2
  // export (ADR-0006) — FR-012 requires accepting and migrating an
  // older-schema-version file, not rejecting it here before migration
  // ever runs. When present, though, they must be well-typed.
  if (
    !isOptional(value.defaultVolumeKind, (kind) =>
      VOLUME_KINDS.has(kind as string),
    )
  ) {
    return false;
  }
  if (
    value.trackEffort !== undefined &&
    typeof value.trackEffort !== 'boolean'
  ) {
    return false;
  }
  if (typeof value.unilateral !== 'boolean') return false;
  return typeof value.discipline === 'string';
}

function isValidSettings(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  if (typeof value.defaultUnit !== 'string' || !UNITS.has(value.defaultUnit)) {
    return false;
  }
  if (typeof value.theme !== 'string' || !THEMES.has(value.theme)) {
    return false;
  }
  if (
    typeof value.firstDayOfWeek !== 'string' ||
    !FIRST_DAYS.has(value.firstDayOfWeek)
  ) {
    return false;
  }
  const increments = value.quickIncrements;
  return (
    isPlainObject(increments) &&
    isFiniteNumber(increments.durationSeconds) &&
    isFiniteNumber(increments.distanceMetres)
  );
}

function isValidLoggingDraft(value: unknown): boolean {
  return (
    isValidWorkout(value) &&
    haveUniqueDraftIds(value.blocks as LoggingDraft['blocks'])
  );
}

/**
 * Structural validation of the whole file. Reports the first problem
 * found, in a fixed order, as a clear message — not every problem at
 * once (matching FR-014's "a clear message," singular).
 */
function validateStructure(
  candidate: Record<string, unknown>,
): string | undefined {
  if (candidate.format !== EXPORT_FORMAT) {
    return 'This file was not produced by this app’s export (unrecognized format).';
  }
  if (
    typeof candidate.schemaVersion !== 'number' ||
    !Number.isInteger(candidate.schemaVersion) ||
    candidate.schemaVersion < 1
  ) {
    return 'This file is missing a valid schema version and cannot be imported.';
  }
  if (
    !Array.isArray(candidate.sessions) ||
    !candidate.sessions.every(isValidWorkout) ||
    !haveUniqueFileNames(candidate.sessions as { id: string }[])
  ) {
    return 'This file’s session data is missing or malformed and cannot be imported.';
  }
  if (
    !Array.isArray(candidate.exerciseCatalogue) ||
    !candidate.exerciseCatalogue.every(isValidExercise) ||
    !haveUniqueIds(candidate.exerciseCatalogue as { id: unknown }[])
  ) {
    return 'This file’s exercise catalogue is missing or malformed and cannot be imported.';
  }
  if (
    candidate.settings !== undefined &&
    !isValidSettings(candidate.settings)
  ) {
    return 'This file’s settings are malformed and cannot be imported.';
  }
  if (
    candidate.loggingDraft !== undefined &&
    !isValidLoggingDraft(candidate.loggingDraft)
  ) {
    return 'This file’s in-progress entry is malformed and cannot be imported.';
  }
  return undefined;
}

export function parseAndValidateExportFile(
  content: string,
): ImportValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return {
      ok: false,
      message: 'This file is not valid — it could not be read as an export.',
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      message: 'This file is not valid — it could not be read as an export.',
    };
  }

  const structuralError = validateStructure(parsed);
  if (structuralError) {
    return { ok: false, message: structuralError };
  }

  const file = parsed as unknown as ExportFile;
  if (file.schemaVersion > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      message:
        'This file was exported by a newer version of the app than this one understands. Update the app before importing it — nothing has been imported.',
    };
  }

  return {
    ok: true,
    file: {
      ...file,
      sessions: file.sessions.map(withStoredDateTime),
      ...(file.loggingDraft && {
        loggingDraft: withStoredDateTime(file.loggingDraft),
      }),
    },
  };
}
