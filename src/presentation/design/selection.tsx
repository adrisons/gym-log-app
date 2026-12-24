/**
 * ADR-0024: selecting several cards to delete them, shared by the diary and
 * the exercises screen. Off until "Select" is pressed; while on, each card
 * is a single toggle and offers no other action.
 */
import { useState } from 'react';
import { Icon } from './icons';

export function useSelection() {
  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  return {
    active,
    selected,
    start: () => setActive(true),
    stop: () => {
      setActive(false);
      setSelected(new Set());
    },
    toggle: (id: string) =>
      setSelected((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
  };
}

export type Selection = ReturnType<typeof useSelection>;

export function SelectToggle({ selection }: { selection: Selection }) {
  return (
    <button
      type="button"
      className="button select-toggle"
      aria-pressed={selection.active}
      onClick={selection.active ? selection.stop : selection.start}
    >
      Select
    </button>
  );
}

export interface SelectionBarProps {
  /** Singular noun for what is being selected. */
  noun: string;
  selection: Selection;
  onDelete: () => void;
}

export function SelectionBar({ noun, selection, onDelete }: SelectionBarProps) {
  const count = selection.selected.size;
  return (
    <div
      className="selection-bar"
      role="toolbar"
      aria-label={`Selected ${noun}s`}
    >
      <span>
        {count} {noun}
        {count === 1 ? '' : 's'} selected
      </span>
      <span className="selection-bar__actions">
        <button
          type="button"
          className="selection-bar__button selection-bar__button--cancel"
          onClick={selection.stop}
        >
          Cancel
        </button>
        <button
          type="button"
          className="selection-bar__button selection-bar__button--delete"
          disabled={count === 0}
          onClick={onDelete}
        >
          <Icon name="trash" />
          Delete
        </button>
      </span>
    </div>
  );
}
