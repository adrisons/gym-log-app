/**
 * Application-layer error types. PHASE 0: a stub. The full error policy
 * (how failures are classified, what `presentation` sees) is Phase 1.
 */

/**
 * Raised when a storage operation fails. `infrastructure/` adapters catch
 * their own low-level errors and rethrow as this, so no infrastructure
 * error object crosses the port boundary (ADR-0002; constitution
 * Principle IV).
 *
 * `kind` (spec 003 FR-012a) is a narrow, optional discriminant for the
 * causes that need a different reaction: quota exceeded, a File System
 * Access permission lost/revoked, a stored schema version newer than this
 * build understands, a damaged stored file (spec 014 FR-007), and a change made
 * elsewhere that a write would replace (spec 023). It is `undefined` for
 * every other failure — not a general error-code system, and never shown
 * to the user directly; `message` remains the only human-readable text.
 */
export class StorageError extends Error {
  override readonly name = 'StorageError';
  /** The change was already on its way: it will finish by itself, so trying
   * again would be a second change. */
  finishesLater = false;
  constructor(
    message: string,
    override readonly cause?: unknown,
    readonly kind?:
      | 'quota-exceeded'
      | 'permission-lost'
      | 'schema-too-new'
      | 'unreadable'
      | 'conflict',
  ) {
    super(message);
  }
}

/** Whether a rejected change will be finished anyway. The storage already
 * shows its result, so the app must go on as if it were done. */
export function willFinishLater(error: unknown): boolean {
  return error instanceof StorageError && error.finishesLater;
}

/** Whether a change failed because the device is full. */
export function isOutOfSpace(error: unknown): boolean {
  return error instanceof StorageError && error.kind === 'quota-exceeded';
}

/** Whether a write was refused to keep a change made elsewhere. */
export function isConflict(error: unknown): boolean {
  return error instanceof StorageError && error.kind === 'conflict';
}

/** The picked file is over the size the caller accepts (spec 014 FR-008). */
export class FileTooLargeError extends Error {
  override readonly name = 'FileTooLargeError';
}

export const SIMILAR_ID_MESSAGE =
  'A workout in this file has almost the same identifier as one of yours. Nothing has been imported.';
