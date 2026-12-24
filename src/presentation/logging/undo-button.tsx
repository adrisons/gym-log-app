/**
 * ADR-0026: the header's Undo control on the new-session and session
 * screens. It reverts the latest change to the session, one step per tap.
 */
import { Icon } from '@/presentation/design/icons';

export interface UndoButtonProps {
  /** What a tap would undo; `undefined` when there is nothing. */
  label: string | undefined;
  onUndo: () => void;
}

export function UndoButton({ label, onUndo }: UndoButtonProps) {
  return (
    <button
      type="button"
      className="icon-button"
      disabled={label === undefined}
      aria-label={label ? `Undo: ${label}` : 'Undo (nothing to undo)'}
      title={label ?? 'Nothing to undo'}
      onClick={onUndo}
    >
      <Icon name="undo" />
    </button>
  );
}
