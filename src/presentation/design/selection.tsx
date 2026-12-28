/**
 * ADR-0026: selecting several rows to act on them at once, shared by the
 * diary, the exercises and the categories (spec 018). Off until "Select" is pressed; while on, each row
 * is a single toggle and offers no other action, and `SelectionBar` docks
 * at the bottom of the screen (ADR-0033).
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
    start: (ids: readonly string[] = []) => {
      setSelected(new Set(ids));
      setActive(true);
    },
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
      className="button button--quiet select-toggle"
      onClick={() => selection.start()}
    >
      Select
    </button>
  );
}

export interface SelectionBarProps {
  /** Singular noun for what is being selected. */
  noun: string;
  /** When it isn't `noun` with an "s". */
  plural?: string;
  selection: Selection;
  /** Omit where several can't be edited at once. */
  onEdit?: () => void;
  onDelete: () => void;
}

export function SelectionBar({
  noun,
  plural = `${noun}s`,
  selection,
  onEdit,
  onDelete,
}: SelectionBarProps) {
  const count = selection.selected.size;
  const counted = count === 1 ? noun : plural;
  const cancelRef = useFocusOnMount(true);
  return (
    <div
      className="selection-bar"
      role="toolbar"
      aria-label={`Selected ${plural}`}
    >
      <span className="selection-bar__count">
        {/* One sentence for assistive tech; a figure and a noun to see. */}
        <span className="visually-hidden">
          {count} {counted} selected
        </span>
        <span className="selection-bar__number" aria-hidden="true">
          {count}
        </span>
        <span className="detail" aria-hidden="true">
          {counted}
        </span>
      </span>
      <span className="selection-bar__actions">
        <button
          ref={cancelRef}
          type="button"
          className="button button--quiet"
          onClick={selection.stop}
        >
          Cancel
        </button>
        {onEdit && (
          <button
            type="button"
            className="button button--icon-label"
            disabled={count === 0}
            onClick={onEdit}
          >
            <Icon name="pencil" />
            Edit
          </button>
        )}
        <button
          type="button"
          className="button button--primary button--icon-label"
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
