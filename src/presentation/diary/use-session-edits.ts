/**
 * The unsaved edits of a past session and their undo history (ADR-0026).
 * Nothing here reaches storage: `SessionDetailScreen` saves on request.
 */
import { useCallback, useMemo, useState } from 'react';
import { withSessionName } from '@/application/diary/session-editing';
import type { EditableSession } from '@/application/diary/session-editing';
import {
  addBlock,
  addExerciseEntry,
  addSet,
  deleteBlock,
  deleteExerciseEntry,
  deleteSet,
  moveExerciseAcrossBlocks,
  renameBlock,
  reorderBlock,
  reorderBlockExercise,
  updateSet,
} from '@/application/logging/draft';
import type { AddSetInput } from '@/application/logging/draft';
import {
  recordChange,
  sameContent,
} from '@/application/logging/session-history';
import type {
  ExerciseEdit,
  HistoryStep,
} from '@/application/logging/session-history';
import type { ExerciseId } from '@/application/logging/use-cases';

interface SessionEdits {
  loaded: EditableSession;
  editable: EditableSession;
  history: HistoryStep<EditableSession>[];
}

export function useSessionEdits() {
  // The edits and their history change together, in one state, so every
  // updater stays pure.
  const [edits, setEdits] = useState<SessionEdits | undefined>(undefined);

  const load = useCallback((loaded: EditableSession) => {
    setEdits({ loaded, editable: loaded, history: [] });
  }, []);

  // Takes an updater, not a next value: a change can come after an `await`
  // (creating an exercise), when other edits may have landed since.
  const change = useCallback(
    (label: string, update: (current: EditableSession) => EditableSession) => {
      setEdits((current) => {
        if (!current) return current;
        const editable = update(current.editable);
        return {
          ...current,
          editable,
          history: recordChange(current.history, current.editable, editable, {
            label,
          }),
        };
      });
    },
    [],
  );

  const recordExerciseEdit = useCallback((edit: ExerciseEdit) => {
    setEdits((current) =>
      current
        ? {
            ...current,
            history: [
              ...current.history,
              { kind: 'exercise', label: 'Exercise edited', ...edit },
            ],
          }
        : current,
    );
  }, []);

  const actions = useMemo(
    () => ({
      renameSession: (name: string | undefined) =>
        change('Workout renamed', (s) => withSessionName(s, name)),
      addBlock: () =>
        change('Block added', (s) => addBlock(s, undefined, 'straightSets')),
      moveBlock: (fromIndex: number, toIndex: number) =>
        change('Block moved', (s) => reorderBlock(s, fromIndex, toIndex)),
      renameBlock: (blockId: string, name: string | undefined) =>
        change('Block renamed', (s) => renameBlock(s, blockId, name)),
      deleteBlock: (blockId: string) =>
        change('Block deleted', (s) => deleteBlock(s, blockId).draft),
      addExercise: (blockId: string, exerciseId: ExerciseId) =>
        change('Exercise added', (s) =>
          addExerciseEntry(s, exerciseId, blockId),
        ),
      moveExerciseWithinBlock: (
        blockId: string,
        fromIndex: number,
        toIndex: number,
      ) =>
        change('Exercise moved', (s) =>
          reorderBlockExercise(s, blockId, fromIndex, toIndex),
        ),
      moveExerciseToBlock: (
        fromBlockId: string,
        entryId: string,
        toBlockId: string,
      ) =>
        change('Exercise moved', (s) =>
          moveExerciseAcrossBlocks(s, fromBlockId, entryId, toBlockId),
        ),
      deleteExercise: (blockId: string, entryId: string) =>
        change(
          'Exercise deleted',
          (s) => deleteExerciseEntry(s, blockId, entryId).draft,
        ),
      // No time of a previous set: the double-tap guard (FR-025) is for
      // logging live, and "Duplicate last set" is a valid edit here.
      addSet: (blockId: string, entryId: string, input: AddSetInput) =>
        change('Set added', (s) =>
          addSet(s, blockId, entryId, input, Date.now(), undefined),
        ),
      updateSet: (
        blockId: string,
        entryId: string,
        setId: string,
        input: AddSetInput,
      ) =>
        change('Set edited', (s) =>
          updateSet(s, blockId, entryId, setId, input),
        ),
      deleteSet: (blockId: string, entryId: string, setId: string) =>
        change(
          'Set deleted',
          (s) => deleteSet(s, blockId, entryId, setId).draft,
        ),
    }),
    [change],
  );

  /** Takes the last step back. A step that edited an exercise can't be undone
   * here: it is returned for the caller to restore, and stays in its place
   * until `forgetStep` says that worked (spec 021 FR-009). */
  const undoLast = (): ExerciseEdit | undefined => {
    const lastStep = edits?.history.at(-1);
    if (!edits || !lastStep) return undefined;
    const history = edits.history.slice(0, -1);
    if (lastStep.kind === 'session') {
      setEdits({ ...edits, editable: lastStep.before, history });
      return undefined;
    }
    return lastStep;
  };

  const forgetStep = useCallback((step: ExerciseEdit) => {
    setEdits(
      (current) =>
        current && {
          ...current,
          history: current.history.filter((other) => other !== step),
        },
    );
  }, []);

  return {
    editable: edits?.editable,
    dirty: edits !== undefined && !sameContent(edits.loaded, edits.editable),
    lastLabel: edits?.history.at(-1)?.label,
    load,
    actions,
    recordExerciseEdit,
    undoLast,
    forgetStep,
  };
}
