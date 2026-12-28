/**
 * Names the page after its screen and, on arrival from another one, moves
 * focus to that screen's heading (spec 019 FR-001). Each screen says its own
 * title, as soon as it knows it, so focus never lands on the previous one's.
 */
import { createContext, useContext, useEffect, useRef } from 'react';
import type { MutableRefObject, ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

const APP_NAME = 'gym-log';

/** The path of the last screen that said its title. */
const ShownPathContext = createContext<
  MutableRefObject<string | undefined> | undefined
>(undefined);

export function PageFocusProvider({ children }: { children: ReactNode }) {
  const shownPathRef = useRef<string | undefined>(undefined);
  return (
    <ShownPathContext.Provider value={shownPathRef}>
      {children}
    </ShownPathContext.Provider>
  );
}

function focusHeading(): void {
  // A screen that already put focus in one of its controls keeps it.
  if (document.activeElement?.closest('main, [role="dialog"]')) return;
  const heading = document.querySelector('h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

/** `undefined` while the screen doesn't know its title yet. */
export function usePageTitle(title: string | undefined): void {
  const { pathname } = useLocation();
  const shownPathRef = useContext(ShownPathContext);

  useEffect(() => {
    if (!title) return;
    document.title = `${title} · ${APP_NAME}`;
    if (!shownPathRef || shownPathRef.current === pathname) return;
    const firstLoad = shownPathRef.current === undefined;
    shownPathRef.current = pathname;
    // Next frame, once the header shows this screen's title. Not cancelled
    // on cleanup: a re-run would find the path already noted.
    if (!firstLoad) requestAnimationFrame(focusHeading);
  }, [title, pathname, shownPathRef]);
}
