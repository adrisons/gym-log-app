/**
 * The check every adapter makes before replacing a workout or the draft, so
 * one window never undoes what another saved (spec 022).
 */
import { StorageError } from '@/application/errors';
import { sameContent } from '@/application/logging/session-history';
import type {
  DraftVersion,
  LoggingDraft,
} from '@/application/ports/logging-draft';
import type { Session } from '@/domain/session';

const changedElsewhere = (): StorageError =>
  new StorageError(
    'This was changed in another window. Nothing has been written.',
    undefined,
    'conflict',
  );

/** A field that is `undefined` in memory is absent once written to a file. */
const asWritten = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value));

const sameStored = (a: Session, b: Session): boolean =>
  sameContent(asWritten(a), asWritten(b));

/** Passes too if `next` is already stored: writing it again changes nothing. */
export function assertSessionUnchanged(
  stored: Session | undefined,
  next: Session,
  replacing: Session | null,
): void {
  if (stored ? sameStored(stored, next) : replacing === null) return;
  if (stored && replacing && sameStored(stored, replacing)) return;
  throw changedElsewhere();
}

export const draftVersion = (draft: LoggingDraft): DraftVersion => ({
  id: draft.id,
  lastEditedAt: draft.lastEditedAt,
  exerciseIds: draft.blocks.flatMap((block) =>
    block.exercises.map((entry) => entry.exerciseId),
  ),
});

const sameVersion = (draft: LoggingDraft, version: DraftVersion): boolean =>
  sameContent(draftVersion(draft), {
    id: version.id,
    lastEditedAt: version.lastEditedAt,
    exerciseIds: version.exerciseIds,
  });

/** `next` is `undefined` when the draft is being removed, which is always
 * fine once there is none. */
export function assertDraftUnchanged(
  stored: LoggingDraft | undefined,
  next: LoggingDraft | undefined,
  replacing: DraftVersion | null,
): void {
  if (!stored) {
    if (!next || replacing === null) return;
  } else if (next && sameVersion(stored, draftVersion(next))) {
    return;
  } else if (replacing && sameVersion(stored, replacing)) {
    return;
  }
  throw changedElsewhere();
}

/** Like `assertDraftUnchanged`, for logging it: the draft must be the one
 * this window saved, or none if it never saved one. */
export function assertDraftLoggable(
  stored: LoggingDraft | undefined,
  replacing: DraftVersion | null,
): void {
  if (stored ? replacing && sameVersion(stored, replacing) : !replacing) return;
  throw changedElsewhere();
}
