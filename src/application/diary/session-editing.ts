/**
 * Session-detail editing (spec 004 FR-005: "any field editable during
 * logging (spec 001) MUST remain editable here"). Reuses spec 001's own
 * `LoggingDraft` shape (synthetic per-level `id`s for stable list keys)
 * purely as an in-memory editing representation of an already-saved
 * `Session` — never persisted as a draft, never touching
 * `StoragePort.saveDraft`/`getDraft`. Every mutation here is followed by
 * `StoragePort.saveSession`, not the draft-promotion path.
 *
 * The edits themselves are `application/logging/draft.ts`'s own operations,
 * the ones a new session uses (spec 011 FR-007). Undo is the shared change history (`application/logging/session-history.ts`,
 * ADR-0026), with no time limit.
 */
import { createSession } from '@/domain/session';
import type { Session } from '@/domain/session';
import { toSessionBlocks } from '@/application/logging/draft';
import { newId } from '@/shared/id';
import type {
  DraftBlock,
  DraftExerciseEntry,
  DraftSet,
} from '@/application/ports/logging-draft';

export interface EditableSession {
  blocks: DraftBlock[];
  notes: string;
  dateTime: string;
  /** Workout name (ADR-0018) — absent means unnamed. */
  name?: string;
}

export function sessionToEditable(session: Session): EditableSession {
  return {
    dateTime: session.dateTime,
    ...(session.name !== undefined ? { name: session.name } : {}),
    notes: session.notes,
    blocks: session.blocks.map((block): DraftBlock => ({
      id: newId(),
      ...(block.name !== undefined ? { name: block.name } : {}),
      type: block.type,
      exercises: block.exercises.map((entry): DraftExerciseEntry => ({
        id: newId(),
        exerciseId: entry.exerciseId,
        notes: entry.notes,
        sets: entry.sets.map((set): DraftSet => ({
          id: newId(),
          ...(set.volume !== undefined ? { volume: set.volume } : {}),
          load: set.load,
          ...(set.effort !== undefined ? { effort: set.effort } : {}),
          setKind: set.setKind,
          completed: set.completed,
        })),
      })),
    })),
  };
}

/** Keeps every field of `original` that no screen edits, like an overall
 * feeling or a duration that came with an import (spec 020 FR-010). */
export function editableToSession(
  editable: EditableSession,
  original: Session,
): Session {
  const kept = { ...original };
  delete kept.name; // One that was cleared is absent from `editable`.
  return createSession({
    ...kept,
    dateTime: editable.dateTime,
    ...(editable.name !== undefined ? { name: editable.name } : {}),
    notes: editable.notes,
    blocks: toSessionBlocks(editable.blocks),
  });
}

/**
 * Sets (or, given `undefined`/blank, clears) the workout's name
 * (ADR-0018). Trims, and treats a blank name as "unnamed" — the optional
 * field is dropped rather than stored as an empty string.
 */
export function withSessionName(
  editable: EditableSession,
  name: string | undefined,
): EditableSession {
  const trimmed = name?.trim();
  if (trimmed) return { ...editable, name: trimmed };
  const unnamed = { ...editable };
  delete unnamed.name;
  return unnamed;
}
