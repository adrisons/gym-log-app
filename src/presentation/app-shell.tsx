/**
 * Layout route rendered around every tab destination (`main.tsx`): a
 * persistent `HeaderNav` pinned at the top of the scroll region (ADR-0043 —
 * supersedes an earlier persistent `BottomNav`). `position: sticky` rather
 * than `fixed`, so screens scroll under its glass (ADR-0028) without any
 * per-screen top padding.
 */
import { Outlet } from 'react-router-dom';
import { HeaderNav } from './nav/header-nav';
import { ScreenTitleProvider } from './nav/screen-title';
import { UpdateNotice } from './pwa/update-notice';
import { InstallOffer } from './pwa/install-offer';
import { UnsavedWorkoutNotice } from './logging/save-failure-notice';
import { StorageNotice } from './storage/storage-notice';
import { UnreadableFilesNotice } from './storage/unreadable-files-notice';
import { NotRestoredNotice } from './diary/not-restored-notice';
import './app-shell.css';

/**
 * `UpdateNotice`/`InstallOffer` render only here, never in `LoggingShell`
 * below — this is what satisfies spec 009 FR-018 (never on `/log`)
 * structurally rather than with a runtime route check
 * (`specs/009-pwa-installability-and-updates/research.md` §3).
 */
export function AppShell() {
  return (
    <ScreenTitleProvider>
      <div className="app-shell">
        <div className="app-shell__content">
          <HeaderNav />
          <StorageNotice />
          <UnsavedWorkoutNotice />
          <NotRestoredNotice />
          <UnreadableFilesNotice />
          <UpdateNotice />
          <InstallOffer />
          <Outlet />
        </div>
      </div>
    </ScreenTitleProvider>
  );
}

/**
 * `docs/requirements.md` FR-1 / `docs/design.md` §6: the logging form is
 * reached from a floating action on the diary, not a permanent nav tab —
 * it renders in its own shell, sharing `AppShell`'s sizing (each screen's
 * own root element still assumes it's inside this flex column, per
 * `app-shell.css`'s comment) but with no `BottomNav`, since it isn't one
 * of the destinations that bar surfaces.
 */
export function LoggingShell() {
  return (
    <div className="app-shell">
      <div className="app-shell__content">
        <StorageNotice />
        <NotRestoredNotice />
        <UnreadableFilesNotice />
        <Outlet />
      </div>
    </div>
  );
}
