/**
 * ADR-0026: selecting several cards to delete them, shared by the diary and
 * the exercises screen. Off until "Select" is pressed; while on, each card
 * is a single toggle and offers no other action, and `SelectionBar` takes
 * the button's place, pinned to the top (ADR-0027).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

/** Focuses the button when it appears, without scrolling the list to it: the
 * control it replaces has just unmounted, taking the focus with it. */
function useFocusOnMount(enabled: boolean) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (enabled) ref.current?.focus({ preventScroll: true });
  }, [enabled]);
  return ref;
}

export function useSelection() {
  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  // Not on the screen's first render: nothing was focused to hand back.
  const [stopped, setStopped] = useState(false);

  const toggle = useCallback(
    (id: string) =>
      setSelected((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );

  return {
    active,
    stopped,
    selected,
    start: () => setActive(true),
    stop: () => {
      setActive(false);
      setStopped(true);
      setSelected(new Set());
    },
    toggle,
  };
}

export type Selection = ReturnType<typeof useSelection>;

export function SelectToggle({ selection }: { selection: Selection }) {
  const ref = useFocusOnMount(selection.stopped);
  return (
    <button
      ref={ref}
      type="button"
      className="button select-toggle"
      onClick={selection.start}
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
  const cancelRef = useFocusOnMount(true);
  return (
    <div
      className="selection-bar"
      role="toolbar"
      aria-label={`Selected ${noun}s`}
    >
      <span className="selection-bar__count">
        {count} {noun}
        {count === 1 ? '' : 's'} selected
      </span>
      <span className="selection-bar__actions">
        <button
          ref={cancelRef}
          type="button"
          className="button"
          onClick={selection.stop}
        >
          Cancel
        </button>
        <button
          type="button"
          className="button button--danger button--icon-label"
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
