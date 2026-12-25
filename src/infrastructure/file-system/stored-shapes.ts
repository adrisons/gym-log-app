/**
 * The least a stored file must look like to be used. Deliberately loose:
 * hiding a real workout over an odd field would be worse than showing it.
 * An import is checked in full (`application/data-transfer/
 * import-validation.ts`).
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasBlocks(value: unknown): boolean {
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
          (entry) => isRecord(entry) && Array.isArray(entry.sets),
        ),
    )
  );
}

export const isStoredSession = hasBlocks;
export const isStoredDraft = hasBlocks;
export const isStoredSettings = isRecord;

export function isStoredCatalogue(value: unknown): boolean {
  return Array.isArray(value) && value.every(isRecord);
}

export interface StoredMeta {
  schemaVersion: number;
}

export function isStoredMeta(value: unknown): boolean {
  return isRecord(value) && Number.isInteger(value.schemaVersion);
}
