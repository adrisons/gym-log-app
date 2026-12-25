/**
 * ADR-0029: Chrome keeps the chosen data folder across visits but not the
 * permission to open it, and only grants it again from a tap. Until then
 * nothing can be read or written, so this stands in front of the whole app
 * and asks, before any screen loads data.
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useStorageStatusStore } from '@/application/storage-status-store';

export function FolderAccessGate({ children }: { children: ReactNode }) {
  const status = useStorageStatusStore((s) => s.status);
  const load = useStorageStatusStore((s) => s.load);
  const reconfirm = useStorageStatusStore((s) => s.reconfirm);
  const reconfirming = useStorageStatusStore((s) => s.reconfirming);
  const declined = useStorageStatusStore((s) => Boolean(s.reconfirmError));
  const [checked, setChecked] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    load()
      // A status that can't be read is no reason to keep the app closed.
      .catch((error: unknown) => {
        console.error('Failed to check folder access', error);
      })
      .finally(() => setChecked(true));
  }, [load]);

  const needsAccess =
    status?.kind === 'file-system' &&
    status.permission === 'needs-reconfirmation';
  // It guards the launch only: once open it stays open, so a permission lost
  // later doesn't take the app (and Settings' own reconnect) off the screen.
  if (checked && !needsAccess && !opened) setOpened(true);

  if (opened) return children;
  if (!checked || !needsAccess) return <div aria-hidden="true" />;

  return (
    <div className="app-shell">
      <div className="app-shell__content">
        <main className="screen">
          <section className="card" aria-labelledby="folder-access-title">
            <h1 id="folder-access-title">Reconnect your folder</h1>
            <p>
              Your data is in the folder &ldquo;{status.folderName}&rdquo;. Your
              browser needs your permission to open it again.
            </p>
            <p className="empty-text">
              If your browser offers to allow it on every visit, choose that to
              skip this step.
            </p>
            <button
              type="button"
              className="button button--primary"
              disabled={reconfirming}
              onClick={() => void reconfirm()}
            >
              {reconfirming ? 'Reconnecting…' : 'Reconnect folder'}
            </button>
            {declined && (
              <p role="alert">
                The folder wasn&rsquo;t opened. Your data is still there. Try
                again and choose to allow access.
              </p>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
