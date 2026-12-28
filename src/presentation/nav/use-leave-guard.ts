/**
 * Asks before leaving a screen with unsaved edits, whichever way it is left:
 * a link, the browser's back button or the phone's back gesture (spec 020
 * FR-003). For a reload or a closed tab, only the browser itself can ask.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useBlocker, useNavigate } from 'react-router-dom';

export interface LeaveGuard {
  /** The user is leaving and has to say what happens to the edits. */
  asking: boolean;
  stay: () => void;
  /** Goes where the user was heading, or to `fallback`, without asking. */
  leave: (fallback: string) => void;
}

export function useLeaveGuard(unsaved: boolean): LeaveGuard {
  const navigate = useNavigate();
  const leaving = useRef(false);
  const blocker = useBlocker(
    useCallback(() => unsaved && !leaving.current, [unsaved]),
  );
  // `leave` often runs after a save, when the render it came from is old.
  const latest = useRef(blocker);
  useLayoutEffect(() => {
    latest.current = blocker;
  });

  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const stay = useCallback(() => latest.current.reset?.(), []);
  const leave = useCallback(
    (fallback: string) => {
      leaving.current = true;
      if (latest.current.state === 'blocked') latest.current.proceed();
      else void navigate(fallback);
    },
    [navigate],
  );
  return { asking: blocker.state === 'blocked', stay, leave };
}
