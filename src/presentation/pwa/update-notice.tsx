/**
 * FR-001-005/FR-018: a non-blocking notice that a new version has
 * downloaded and is ready to apply. Rendered once inside `AppShell` —
 * never `LoggingShell` — which is what keeps it off the logging screen
 * (`/log`) structurally (research.md §3). Never applies anything on its
 * own: `applyUpdate()` only ever runs from the user's own tap (FR-002/
 * FR-004, Principle II).
 */
import { useState } from 'react';
import { useLoggingSession } from '@/application/logging/logging-store';
import { useSettingsStore } from '@/application/settings-store';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { usePwaLifecycleStore } from '@/application/pwa-lifecycle-store';
import { useUnconfirmedEntryTracker } from '@/application/logging/unconfirmed-entry-tracker';
import { Banner } from '@/presentation/design/banner';

export function UpdateNotice() {
  const updateAvailable = usePwaLifecycleStore((s) => s.updateAvailable);
  const applyUpdate = usePwaLifecycleStore((s) => s.applyUpdate);
  const hasUnconfirmedEntry = useUnconfirmedEntryTracker((s) => s.count > 0);
  // Updating reloads the app, which would lose anything only in memory
  // (spec 014 FR-002).
  const hasUnsavedChanges = useStorageStatusStore(
    ({ status }) => status?.kind === 'file-system' && status.unsavedChanges,
  );
  const formNotSaved = useLoggingSession(
    (s) => s.saveFailure !== undefined || s.savesRunning > 0,
  );
  const preferenceNotSaved = useSettingsStore((s) => s.unsaved);
  // Local, not persisted (FR-004: declining never forces anything) — the
  // notice can reappear on the next screen visit; there is at most one
  // real update per running session anyway.
  const [laterTapped, setLaterTapped] = useState(false);

  const wouldLoseData =
    hasUnconfirmedEntry ||
    hasUnsavedChanges ||
    formNotSaved ||
    preferenceNotSaved;
  if (!updateAvailable || wouldLoseData || laterTapped) return null;

  return (
    <Banner
      label="Update available"
      actions={
        <>
          <button
            type="button"
            className="button button--primary"
            onClick={() => void applyUpdate()}
          >
            Update
          </button>
          <button
            type="button"
            className="button button--quiet"
            onClick={() => setLaterTapped(true)}
          >
            Later
          </button>
        </>
      }
    >
      <p>A new version is ready.</p>
    </Banner>
  );
}
