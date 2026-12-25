/**
 * ADR-0019: the session detail screen's own header menu — a "⋮"
 * `OverflowMenu` offering "Delete workout", portalled into `HeaderNav` in
 * place of the app menu (`useScreenHeaderActions`). Renaming is done on the
 * title itself (ADR-0031). Delete is a plain `onDelete` — the caller owns the
 * confirmation and the storage write.
 */
import { Icon } from '@/presentation/design/icons';
import { OverflowMenu } from '../logging/overflow-menu';
import '../logging/logging.css';

export interface SessionActionsMenuProps {
  /** The workout's current name, if it has one. */
  name: string | undefined;
  onDelete: () => void;
  /** Disables Delete while a save/delete is already in flight. */
  busy: boolean;
}

export function SessionActionsMenu({
  name,
  onDelete,
  busy,
}: SessionActionsMenuProps) {
  return (
    <OverflowMenu label="Workout actions" title={name ?? 'Workout'}>
      <button
        type="button"
        className="button button--icon-label"
        disabled={busy}
        aria-disabled={busy}
        onClick={onDelete}
      >
        <Icon name="trash" />
        Delete workout
      </button>
    </OverflowMenu>
  );
}
