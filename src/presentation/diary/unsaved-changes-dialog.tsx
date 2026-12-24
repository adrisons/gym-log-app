/**
 * Shown when the user taps the header's back arrow on a session with
 * unsaved edits: Save and leave, Discard and leave, or Keep editing.
 * Replaces a bare `window.confirm`, which could only discard (it had no way
 * to save). Same modal shell as the rest of the app's popups (backdrop +
 * centred dialog); Escape or a click on the backdrop means "keep editing".
 */
import { useEffect, useRef } from 'react';
import { Icon } from '@/presentation/design/icons';
import '../logging/logging.css';

export interface UnsavedChangesDialogProps {
  /** Disables Save while a save (or an exercise creation it must wait for)
   * is still in flight. */
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onKeepEditing: () => void;
}

export function UnsavedChangesDialog({
  busy,
  onSave,
  onDiscard,
  onKeepEditing,
}: UnsavedChangesDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => {
      previouslyFocused?.focus();
    };
  }, []);

  return (
    <div
      className="block-card__rename-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onKeepEditing();
      }}
    >
      <div
        ref={dialogRef}
        className="block-card block-card__rename-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label="Unsaved changes"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onKeepEditing();
          }
        }}
      >
        <p>You have unsaved changes to this session.</p>
        <button
          type="button"
          className="logging-button logging-button--primary logging-button--icon-label"
          disabled={busy}
          aria-disabled={busy}
          onClick={onSave}
        >
          <Icon name="check" />
          Save session
        </button>
        <button
          type="button"
          className="logging-button logging-button--icon-label"
          onClick={onDiscard}
        >
          <Icon name="trash" />
          Discard changes
        </button>
        <button
          type="button"
          className="logging-button logging-button--icon-label"
          onClick={onKeepEditing}
        >
          <Icon name="close" />
          Keep editing
        </button>
      </div>
    </div>
  );
}
