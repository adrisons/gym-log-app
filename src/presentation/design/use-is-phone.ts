/**
 * Whether the app is running on a phone, where dialogs and menus open as a
 * bottom drawer (ADR-0023). A phone is a narrow viewport, or a touch screen
 * too short to be anything else (landscape). The one place that decides it:
 * CSS follows the class names this drives, not its own media query.
 */
import { useSyncExternalStore } from 'react';

export const PHONE_QUERY =
  '(max-width: 599px), (pointer: coarse) and (max-height: 500px)';

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia?.(PHONE_QUERY);
  media?.addEventListener('change', onChange);
  return () => media?.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  return window.matchMedia?.(PHONE_QUERY).matches === true;
}

export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot);
}
