/** The last resort: a failure while drawing leaves a message and a way out
 * instead of an empty page (spec 014 FR-004). React only offers this to
 * class components. */
import { Component } from 'react';
import type { ReactNode } from 'react';
import { useLoggingSession } from '@/application/logging/logging-store';
import { useSettingsStore } from '@/application/settings-store';
import { UnsavedWorkoutNotice } from '@/presentation/logging/save-failure-notice';
import { UnsavedPreferenceNotice } from '@/presentation/settings/unsaved-preference-notice';
import { StorageNotice } from '@/presentation/storage/storage-notice';

export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="app-shell">
        <div className="app-shell__content">
          {/* Reloading loses what is only in memory: save it first. */}
          <StorageNotice />
          <UnsavedWorkoutNotice />
          <UnsavedPreferenceNotice />
          <main className="screen">
            <section
              className="card message-card"
              role="alert"
              aria-labelledby="error-boundary-title"
            >
              <h1 id="error-boundary-title">Something went wrong</h1>
              <p>
                This screen stopped working. Everything you saved is still
                there.
              </p>
              <ReloadButton />
            </section>
          </main>
        </div>
      </div>
    );
  }
}

/** Waits for the saves still running, which reloading would cut off. */
function ReloadButton() {
  const savingForm = useLoggingSession((s) => s.savesRunning > 0);
  const savingSettings = useSettingsStore((s) => s.unsaved && !s.saveFailed);
  const saving = savingForm || savingSettings;
  return (
    <button
      type="button"
      className="button button--primary"
      disabled={saving}
      onClick={() => window.location.reload()}
    >
      {saving ? 'Saving…' : 'Reload the app'}
    </button>
  );
}
