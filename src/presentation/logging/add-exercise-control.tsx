/**
 * A button that opens `ExerciseSearchField` inside the shared `Modal`
 * (design request: search shouldn't sit in view, nor share scroll space
 * with the rest of the block, before the user has asked for it —
 * docs/design.md §2). Closes back to the button on a selection/creation,
 * Escape, or a tap on the backdrop.
 */
import { useState } from 'react';
import type { Exercise } from '@/application/logging/use-cases';
import { Icon } from '@/presentation/design/icons';
import { Modal } from '@/presentation/design/modal';
import { ExerciseSearchField } from './exercise-search-field';
import './logging.css';

export interface AddExerciseControlProps {
  buttonLabel: string;
  fieldLabel: string;
  search: (query: string) => Exercise[];
  onSelectExercise: (exercise: Exercise) => void;
  /** Rejects if the exercise wasn't saved: the dialog stays open. */
  onCreateExercise: (name: string) => Promise<void>;
}

export function AddExerciseControl({
  buttonLabel,
  fieldLabel,
  search,
  onSelectExercise,
  onCreateExercise,
}: AddExerciseControlProps) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState(false);

  const create = async (name: string) => {
    if (creating) return;
    setCreating(true);
    setFailed(false);
    try {
      await onCreateExercise(name);
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="button button--icon-label"
        onClick={(event) => {
          // Safari doesn't focus a tapped button; `Modal` returns focus to
          // whatever had it when it opened.
          event.currentTarget.focus();
          setFailed(false);
          setOpen(true);
        }}
      >
        <Icon name="plus" />
        {buttonLabel}
      </button>
      {open && (
        <Modal
          title="Add exercise"
          label={fieldLabel}
          onClose={() => setOpen(false)}
        >
          <ExerciseSearchField
            label={fieldLabel}
            search={search}
            autoFocus
            onSelectExercise={(exercise) => {
              onSelectExercise(exercise);
              setOpen(false);
            }}
            onCreateExercise={(name) => void create(name)}
          />
          {failed && (
            <p role="alert">That exercise wasn&rsquo;t saved. Try again.</p>
          )}
        </Modal>
      )}
    </>
  );
}
