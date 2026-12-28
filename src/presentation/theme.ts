/**
 * Theme application (spec 006 FR-001/003). Shared between the composition
 * root's OS-preference listener (`main.tsx`) and `ThemeSection` so both
 * apply `document.documentElement.dataset.theme` the same way: `'system'`
 * resolves to whatever the OS currently prefers; `'light'`/`'dark'` are
 * set directly as an explicit override. The status bar follows too.
 */

export function currentSystemPreference(): 'light' | 'dark' {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export function applyTheme(theme: 'light' | 'dark' | 'system'): void {
  document.documentElement.dataset.theme =
    theme === 'system' ? currentSystemPreference() : theme;
  syncStatusBar();
}

/** Gives the status bar the canvas colour of the theme in use. Left alone
 * while the stylesheet hasn't loaded: index.html's own values then hold. */
function syncStatusBar(): void {
  const canvas = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-canvas')
    .trim();
  if (!canvas) return;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute('content', canvas);
  }
}
