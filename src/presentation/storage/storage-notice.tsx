/**
 * Says, on every screen, when data isn't safe: the folder is disconnected,
 * or changes are only in memory (spec 014 FR-002). It goes away by itself
 * and never stands in the way of logging.
 */
import { useStorageStatusStore } from '@/application/storage-status-store';
import { Banner } from '@/presentation/design/banner';
import { FolderAccessButton } from './folder-access-button';

export function StorageNotice() {
  const status = useStorageStatusStore((s) => s.status);
  const declined = useStorageStatusStore((s) => Boolean(s.reconfirmError));
  if (status?.kind !== 'file-system') return null;

  if (status.permission === 'needs-reconfirmation') {
    return (
      <Banner
        label="Folder disconnected"
        actions={<FolderAccessButton label="Reconnect folder" />}
      >
        <p>
          Your folder &ldquo;{status.folderName}&rdquo; is disconnected.
          Reconnect it to see and save your workouts.
          {status.unsavedChanges &&
            ' Your latest changes will be lost if you close the app.'}
        </p>
        {declined && <p role="alert">The folder wasn&rsquo;t opened.</p>}
      </Banner>
    );
  }

  if (status.unsavedChanges) {
    return (
      <Banner
        label="Not saved yet"
        actions={
          status.folderName === undefined ? (
            <FolderAccessButton label="Choose folder" busyLabel="Opening…" />
          ) : (
            <FolderAccessButton label="Try again" busyLabel="Saving…" />
          )
        }
      >
        <p>
          Not saved yet. Your latest changes will be lost if you close the app.
          {status.folderName === undefined && ' Choose a folder to keep them.'}
        </p>
        {declined && <p role="alert">Your changes still aren&rsquo;t saved.</p>}
      </Banner>
    );
  }

  return null;
}
