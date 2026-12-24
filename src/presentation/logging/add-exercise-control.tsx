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
  onCreateExercise: (name: string) => void;
}

export function AddExerciseControl({
  buttonLabel,
  fieldLabel,
  search,
  onSelectExercise,
  onCreateExercise,
}: AddExerciseControlProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="button button--icon-label"
        onClick={(event) => {
          // Safari doesn't focus a tapped button; `Modal` returns focus to
          // whatever had it when it opened.
          event.currentTarget.focus();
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
            onCreateExercise={(name) => {
              onCreateExercise(name);
              setOpen(false);
            }}
          />
        </Modal>
      )}
    </>
  );
}
