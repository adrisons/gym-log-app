/**
 * Screens that aren't part of the first download (spec 011 FR-001, spec 024
 * FR-004). The logging screen must never be one of them (constitution
 * Principle II), nor the diary, where the app opens.
 */
import { Component, lazy, Suspense } from 'react';
import type { ComponentType, ReactNode } from 'react';

const loaders = {
  sessionDetail: () =>
    import('./diary/session-detail-screen').then((m) => ({
      default: m.SessionDetailScreen,
    })),
  exercises: () =>
    import('./catalogue/exercise-catalogue-screen').then((m) => ({
      default: m.ExerciseCatalogueScreen,
    })),
  search: () =>
    import('./search/exercise-search-screen').then((m) => ({
      default: m.ExerciseSearchScreen,
    })),
  progression: () =>
    import('./progression/progression-screen').then((m) => ({
      default: m.ProgressionScreen,
    })),
  insights: () =>
    import('./insights/insights-screen').then((m) => ({
      default: m.InsightsScreen,
    })),
  categories: () =>
    import('./category/categories-screen').then((m) => ({
      default: m.CategoriesScreen,
    })),
  settings: () =>
    import('./settings/settings-screen').then((m) => ({
      default: m.SettingsScreen,
    })),
};

/** A screen that can't be downloaded says so, instead of blanking the app. */
class LoadErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="screen" aria-label="Screen not loaded">
        <p role="alert">
          This screen couldn&rsquo;t be loaded. Check your connection and
          reload. Your data is safe.
        </p>
        <button
          type="button"
          className="button button--primary"
          onClick={() => window.location.reload()}
        >
          Reload
        </button>
      </main>
    );
  }
}

/** Wraps a screen fetched by `load` on first use. */
export function lazyScreen(
  load: () => Promise<{ default: ComponentType }>,
): ComponentType {
  const Screen = lazy(load);
  return function LazyScreen() {
    return (
      <LoadErrorBoundary>
        <Suspense fallback={<main className="screen" aria-busy="true" />}>
          <Screen />
        </Suspense>
      </LoadErrorBoundary>
    );
  };
}

export const SessionDetailScreen = lazyScreen(loaders.sessionDetail);
export const ExerciseCatalogueScreen = lazyScreen(loaders.exercises);
export const ExerciseSearchScreen = lazyScreen(loaders.search);
export const ProgressionScreen = lazyScreen(loaders.progression);
export const InsightsScreen = lazyScreen(loaders.insights);
export const CategoriesScreen = lazyScreen(loaders.categories);
export const SettingsScreen = lazyScreen(loaders.settings);

/** Long enough for the first screen to settle where idleness can't be told
 * (Safari). */
const FALLBACK_DELAY_MS = 3000;

function whenIdle(run: () => void): void {
  if ('requestIdleCallback' in window) window.requestIdleCallback(run);
  else setTimeout(run, FALLBACK_DELAY_MS);
}

/**
 * Fetches every lazy screen, one at a time and only while the browser is idle.
 * Without this, a tab left open while another one installs a new version
 * would lose the screens it hadn't opened yet (spec 009 FR-004).
 */
export function fetchScreensWhenIdle(): void {
  const pending = Object.values(loaders);
  const next = (): void => {
    const load = pending.shift();
    if (!load) return;
    whenIdle(() => {
      // Opening the screen tries again, and reports it if it still fails.
      load().then(next, next);
    });
  };
  next();
}
