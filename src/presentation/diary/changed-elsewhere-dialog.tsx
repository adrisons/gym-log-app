/**
 * Shown when saving a past workout would undo what another window did to it
 * (spec 022): keep this version, take the other, or go on editing. Nothing
 * has been written when it appears; Escape or the backdrop keep editing.
 */
import { Icon } from '@/presentation/design/icons';
import { Modal } from '@/presentation/design/modal';
import '../logging/logging.css';

export interface ChangedElsewhereDialogProps {
  /** The other window deleted the workout. */
  deleted: boolean;
  busy: boolean;
  onKeepMine: () => void;
  onTakeTheirs: () => void;
  onKeepEditing: () => void;
}

export function ChangedElsewhereDialog({
  deleted,
  busy,
  onKeepMine,
  onTakeTheirs,
  onKeepEditing,
}: ChangedElsewhereDialogProps) {
  return (
    <Modal
      title={
        deleted ? 'Deleted in another window' : 'Changed in another window'
      }
      role="alertdialog"
      onClose={onKeepEditing}
    >
      <p>
        {deleted
          ? 'This workout was deleted while you were editing it. Nothing has been saved.'
          : 'This workout was saved while you were editing it. Nothing has been overwritten.'}
      </p>
      <button
        type="button"
        className="button button--primary button--icon-label"
        disabled={busy}
        onClick={onKeepMine}
      >
        <Icon name="check" />
        {deleted ? 'Save it again' : 'Keep my version'}
      </button>
      <button
        type="button"
        className="button button--icon-label"
        disabled={busy}
        onClick={onTakeTheirs}
      >
        <Icon name={deleted ? 'trash' : 'undo'} />
        {deleted ? 'Leave it deleted' : 'Use the other version'}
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
