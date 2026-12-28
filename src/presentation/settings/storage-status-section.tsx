/**
 * FR-006-009/FR-017: states which storage adapter (ADR-0002) is active on
 * this device and, for the File System Access adapter, the chosen
 * folder's name or a control to reconfirm a lost permission. Read-only
 * except for the reconfirm action — there is no control to pick a
 * different folder (spec.md Non-Goals).
 */
import { useEffect, type ReactNode } from 'react';
import { useStorageDurabilityStore } from '@/application/storage-durability-store';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { FolderAccessButton } from '@/presentation/storage/folder-access-button';

export function StorageStatusSection({
  children,
}: {
  /** The size readout, shown inside the section. */
  children?: ReactNode;
}) {
  const status = useStorageStatusStore((s) => s.status);
  const loaded = useStorageStatusStore((s) => s.loaded);
  const reconfirmError = useStorageStatusStore((s) => s.reconfirmError);
  const load = useStorageStatusStore((s) => s.load);
  const persisted = useStorageDurabilityStore((s) => s.persisted);
  const checkPersistence = useStorageDurabilityStore((s) => s.check);

  useEffect(() => {
    load().catch((error: unknown) => {
      console.error('Failed to read the storage status', error);
    });
  }, [load]);

  useEffect(() => {
    void checkPersistence();
  }, [checkPersistence]);

  return (
    <section className="settings-section" aria-label="Storage">
      <h2 className="settings-heading detail marked">Storage</h2>
      {children}
      {!loaded || !status ? null : status.kind === 'indexed-db' ? (
        <>
          <p className="field-label">
            Your data is stored in this browser/app&rsquo;s own storage on this
            device.
          </p>
          {persisted !== undefined && (
            <p className="field-label">
              {persisted
                ? 'The browser has agreed to keep it, even when space runs low.'
                : 'The browser may delete it when space runs low. Saving a workout asks it to keep it. Export a copy under Data to be safe.'}
            </p>
          )}
        </>
      ) : status.folderName === undefined ? (
        <p className="field-label">
          A folder will be chosen automatically the first time you save
          something.
        </p>
      ) : status.permission === 'granted' ? (
        <p className="field-label">
          Your data is stored in the folder &ldquo;{status.folderName}
          &rdquo; on this device.
        </p>
      ) : (
        <>
          <p className="field-label">
            Access to your data folder (&ldquo;{status.folderName}&rdquo;) needs
            to be reconfirmed.
          </p>
          <FolderAccessButton label="Reconnect folder access" />
          {reconfirmError && (
            <p className="field-label" role="alert">
              {reconfirmError}
            </p>
          )}
        </>
      )}
    </section>
  );
}
