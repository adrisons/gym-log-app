/**
 * Shown when the user taps the header's back arrow on a session with
 * unsaved edits: Save and leave, Discard and leave, or Keep editing.
 * Replaces a bare `window.confirm`, which could only discard (it had no way
 * to save). Uses the shared `Modal`; Escape or a click on the backdrop means
 * "keep editing".
 */
import { Icon } from '@/presentation/design/icons';
import { Modal } from '@/presentation/design/modal';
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
  return (
    <Modal title="Unsaved changes" role="alertdialog" onClose={onKeepEditing}>
      <p>You have unsaved changes to this session.</p>
      <button
        type="button"
        className="button button--primary button--icon-label"
        disabled={busy}
        aria-disabled={busy}
        onClick={onSave}
      >
        <Icon name="check" />
        Save session
      </button>
      <button
        type="button"
        className="button button--icon-label"
        onClick={onDiscard}
      >
        <Icon name="trash" />
        Discard changes
      </button>
      <button
        type="button"
        className="button button--icon-label"
        onClick={onKeepEditing}
      >
        <Icon name="close" />
        Keep editing
      </button>
    </Modal>
  );
}
