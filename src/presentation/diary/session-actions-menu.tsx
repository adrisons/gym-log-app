/**
 * ADR-0019: the session detail screen's own header menu — a "⋮"
 * `OverflowMenu` offering "Rename workout" and "Delete workout", portalled
 * into `HeaderNav` in place of the app menu (`useScreenHeaderActions`).
 *
 * Rename opens the same small popup dialog `BlockCard`'s rename uses
 * (shared `.block-card__rename-*` classes): Enter submits, Escape/Cancel/a
 * backdrop click discard. An empty name clears it back to "unnamed"
 * (ADR-0018). Delete is a plain `onDelete` — the caller owns the
 * confirmation and the storage write.
 */
import { useRef, useState } from 'react';
import { Icon } from '@/presentation/design/icons';
import { MAX_NAME_LENGTH } from '@/presentation/design/input-limits';
import { OverflowMenu } from '../logging/overflow-menu';
import '../logging/logging.css';

export interface SessionActionsMenuProps {
  /** The workout's current name, if it has one. */
  name: string | undefined;
  onRename: (name: string | undefined) => void;
  onDelete: () => void;
  /** Disables Delete while a save/delete is already in flight. */
  busy: boolean;
}

export function SessionActionsMenu({
  name,
  onRename,
  onDelete,
  busy,
}: SessionActionsMenuProps) {
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  function openRename(trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setNameInput(name ?? '');
    setEditing(true);
  }

  function closeRename() {
    setEditing(false);
  }

  return (
    <>
      <OverflowMenu label="Workout actions">
        <button
          type="button"
          className="logging-button logging-button--icon-label"
          onClick={(event) => openRename(event.currentTarget)}
        >
          <Icon name="pencil" />
          Rename workout
        </button>
        <button
          type="button"
          className="logging-button logging-button--icon-label"
          disabled={busy}
          aria-disabled={busy}
          onClick={onDelete}
        >
          <Icon name="trash" />
          Delete workout
        </button>
      </OverflowMenu>
      {editing && (
        <div
          className="block-card__rename-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeRename();
          }}
        >
          <form
            className="block-card block-card__rename-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Rename workout"
            onSubmit={(event) => {
              event.preventDefault();
              const trimmed = nameInput.trim();
              onRename(trimmed === '' ? undefined : trimmed);
              closeRename();
            }}
          >
            <label className="logging-screen__field-label">
              <span>Workout name</span>
              <input
                type="text"
                className="logging-field-input"
                value={nameInput}
                maxLength={MAX_NAME_LENGTH}
                onChange={(event) => setNameInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    closeRename();
                  }
                }}
                autoFocus
              />
            </label>
            <div className="block-card__rename-actions">
              <button
                type="submit"
                className="logging-button logging-button--primary logging-button--icon-label"
              >
                <Icon name="check" />
                Save
              </button>
              <button
                type="button"
                className="logging-button logging-button--icon-label"
                onClick={closeRename}
              >
                <Icon name="close" />
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
