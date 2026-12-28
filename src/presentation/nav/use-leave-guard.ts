/**
 * Asks before leaving a screen with unsaved edits, whichever way it is left:
 * a link, the browser's back button or the phone's back gesture (spec 021
 * FR-003). For a reload or a closed tab, only the browser itself can ask.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { useBlocker, useNavigate } from 'react-router-dom';
import type { Blocker } from 'react-router-dom';

export interface LeaveGuard {
  /** The user is leaving and has to say what happens to the edits. */
  asking: boolean;
  stay: () => void;
  /** Goes where the user was heading, or to `fallback`, without asking. */
  leave: (fallback: string) => void;
}

/** A field being typed in, like a title, becomes an edit when it loses focus,
 * and going back or reloading doesn't take the focus away. */
function finishTyping(): void {
  const { activeElement } = document;
  if (activeElement instanceof HTMLInputElement) {
    flushSync(() => activeElement.blur());
  }
}

export function useLeaveGuard(unsaved: boolean): LeaveGuard {
  const navigate = useNavigate();
  const leaving = useRef(false);
  const latestUnsaved = useRef(unsaved);
  useLayoutEffect(() => {
    latestUnsaved.current = unsaved;
  });
  const blocker = useBlocker(
    useCallback(() => {
      if (leaving.current) return false;
      finishTyping();
      return latestUnsaved.current;
    }, []),
  );
  // The attempt to leave that the user took back; each one is a new object.
  // The router drops it a moment later than this, and the question must not
  // flash back meanwhile.
  const [declined, setDeclined] = useState<Blocker | undefined>(undefined);
  // `leave` often runs after a save, when the render it came from is old.
  const latest = useRef(blocker);
  useLayoutEffect(() => {
    latest.current = blocker;
  });

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      finishTyping();
      if (latestUnsaved.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const stay = useCallback(() => {
    setDeclined(latest.current);
    latest.current.reset?.();
  }, []);
  const leave = useCallback(
    (fallback: string) => {
      leaving.current = true;
      if (latest.current.state === 'blocked') latest.current.proceed();
      else void navigate(fallback);
    },
    [navigate],
  );
  const asking = blocker.state === 'blocked' && blocker !== declined;
  return { asking, stay, leave };
}
