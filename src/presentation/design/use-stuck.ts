/**
 * Whether a `position: sticky` element is currently pinned, told by it no
 * longer sitting at the top of its parent. Lets a pinned header take a
 * backdrop only while something is passing under it (ADR-0034).
 */
import { useEffect, useRef, useState } from 'react';

export function useStuck<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      const parent = node.parentElement;
      if (!parent) return;
      setStuck(
        node.getBoundingClientRect().top - parent.getBoundingClientRect().top >
          1,
      );
    };
    // Captured: the scroll happens in the app's own region, not the window.
    window.addEventListener('scroll', measure, {
      capture: true,
      passive: true,
    });
    return () => window.removeEventListener('scroll', measure, true);
  }, []);

  return { ref, stuck };
}
