/**
 * The least a stored file must look like to be used: what the screens and
 * the migrations read without checking. Deliberately no stricter, since
 * hiding a real workout over an odd field would be worse than showing it. An
 * import is checked in full (`application/data-transfer/
 * import-validation.ts`).
 */
import type { SessionId } from '../../domain/ids';
import type { LoggingDraft } from '../../application/ports/storage-port';
import { haveUniqueDraftIds } from '../../application/unique-ids';
import { CURRENT_SCHEMA_VERSION } from '../schema-version';
import {
  DRAFT_FILE,
  EXERCISES_FILE,
  META_FILE,
  PENDING_BULK_WRITE_FILE,
  SESSIONS_DIR,
  sessionPath,
  SETTINGS_FILE,
} from './layout';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isString = (value: unknown) => typeof value === 'string';
/** `1e999` is valid JSON, but would be written back as `null`. */
const isNumber = (value: unknown) => Number.isFinite(value);
const isOneOf = (options: string[]) => (value: unknown) =>
  options.includes(value as string);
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

/** Only what a kind is drawn or added up with. `band` is retired (ADR-0016)
 * but may still be stored. */
function isLoad(value: unknown): boolean {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case 'weight':
      return isNumber(value.value) && isOneOf(['kg', 'lb'])(value.unit);
    case 'bodyweight':
      return isOptional(value.addedOrAssistedKg, isNumber);
    case 'freeText':
      return isString(value.text);
    case 'band':
      return isString(value.label);
    default:
      return value.kind === 'none';
  }
}

function isVolume(value: unknown): boolean {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case 'reps':
      return isNumber(value.count);
    case 'duration':
      return isNumber(value.seconds);
    case 'distance':
      return isNumber(value.metres);
    default:
      return false;
  }
}

/** A set may have a load and no volume (`domain/set.ts`). */
function isSet(value: unknown): boolean {
  return (
    isRecord(value) &&
    isLoad(value.load) &&
    isOptional(value.volume, isVolume) &&
    isOptional(value.effort, isNumber)
  );
}

function isEntry(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.exerciseId) &&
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

function isWorkout(value: unknown): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isDate(value.dateTime) &&
    isOptional(value.name, isString) &&
    isOptional(value.notes, isString) &&
    isOptional(value.overallFeeling, isNumber) &&
    isOptional(value.durationSeconds, isNumber) &&
    isListOf(value.blocks, isBlock)
  );
}

/** The form can't edit what it can't tell apart. */
function isDraft(value: unknown): boolean {
  return (
    isWorkout(value) &&
    haveUniqueDraftIds(value.blocks as LoggingDraft['blocks'])
  );
}

/** Any field may be missing: `withSettingsDefaults` fills it in. */
function isSettings(value: unknown): boolean {
  return (
    isRecord(value) &&
    isOptional(value.defaultUnit, isOneOf(['kg', 'lb'])) &&
    isOptional(value.theme, isOneOf(['light', 'dark', 'system'])) &&
    isOptional(value.firstDayOfWeek, isOneOf(['monday', 'sunday'])) &&
    isOptional(
      value.quickIncrements,
      (increments) =>
        isRecord(increments) &&
        isOptional(increments.durationSeconds, isNumber) &&
        isOptional(increments.distanceMetres, isNumber),
    )
  );
}

function isExercise(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.canonicalName) &&
    isStrings(value.aliases) &&
    // The set form has no controls for any other kind.
    isOptional(
      value.defaultLoadType,
      isOneOf(['weight', 'bodyweight', 'freeText', 'none', 'band']),
    ) &&
    isOptional(
      value.defaultVolumeKind,
      isOneOf(['reps', 'duration', 'distance']),
    ) &&
    // An unknown colour is drawn in grey.
    isOptional(
      value.category,
      (category) =>
        isRecord(category) &&
        isString(category.name) &&
        isString(category.color),
    ) &&
    isOptional(value.muscleGroups, isStrings) &&
    isOptional(value.createdAt, isDate)
  );
}

const isCatalogue = (value: unknown) => isListOf(value, isExercise);

function isMeta(value: unknown): boolean {
  return isRecord(value) && Number.isInteger(value.schemaVersion);
}

const isNewer = (value: unknown) =>
  isRecord(value) &&
  isNumber(value.schemaVersion) &&
  (value.schemaVersion as number) > CURRENT_SCHEMA_VERSION;

/** See `PendingChange` in `bulk-write.ts`. Checked down to each record: it
 * is about to replace good files. */
function isPendingChange(value: unknown): boolean {
  if (!isRecord(value)) return false;
  // Not damaged: its version is refused before anything in it is used.
  if (isNewer(value) || isNewer(value.input)) return true;
  switch (value.kind) {
    case 'import':
      return (
        isMeta(value.input) &&
        isRecord(value.input) &&
        isListOf(value.input.sessions, isWorkout) &&
        isCatalogue(value.input.exercises) &&
        isOptional(value.input.settings, isSettings) &&
        isOptional(value.input.loggingDraft, isDraft) &&
        isOptional(value.input.replacedExercises, (replaced) =>
          isListOf(
            replaced,
            (pair) =>
              isRecord(pair) && isString(pair.from) && isString(pair.into),
          ),
        )
      );
    case 'reset':
      return isMeta(value) && isCatalogue(value.seedExercises);
    case 'delete-before':
      return isDate(value.cutoff);
    case 'catalogue-change':
      return (
        isCatalogue(value.exercises) &&
        isListOf(value.sessions, isWorkout) &&
        isOptional(value.draft, isDraft)
      );
    default:
      return false;
  }
}

const EXPECTED: Record<string, (value: unknown) => boolean> = {
  [EXERCISES_FILE]: isCatalogue,
  [DRAFT_FILE]: isDraft,
  [SETTINGS_FILE]: isSettings,
  [META_FILE]: isMeta,
  [PENDING_BULK_WRITE_FILE]: isPendingChange,
};

/** Whether `value` is usable as what the file at `path` should hold. */
export function isExpectedAt(path: string, value: unknown): boolean {
  if (path.startsWith(`${SESSIONS_DIR}/`)) {
    // A workout is opened and deleted by its id, so by this name.
    return isWorkout(value) && sessionPath(value.id as SessionId) === path;
  }
  return EXPECTED[path]?.(value) ?? true;
}
