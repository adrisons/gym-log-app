/**
 * Scroll helpers shared by the floating scroll affordances (ADR-0020).
 * Every routed screen scrolls inside `.app-shell__content` (`app-shell.css`),
 * not the window, so listeners and `scrollTo` must target that container.
 */
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { prefersReducedMotion } from './motion';

const SCROLL_CONTAINER_SELECTOR = '.app-shell__content';

/** The element a screen scrolls in, or `null` to mean the window. */
export function findScrollContainer(from: Element | null): HTMLElement | null {
  return from?.closest<HTMLElement>(SCROLL_CONTAINER_SELECTOR) ?? null;
}

function scrollTopOf(container: HTMLElement | null): number {
  return container ? container.scrollTop : window.scrollY;
}

function scrollTarget(container: HTMLElement | null): HTMLElement | Window {
  return container ?? window;
}

/** Scrolls the container to its top, instantly under reduced motion. */
export function scrollToTop(container: HTMLElement | null): void {
  const options: ScrollToOptions = {
    top: 0,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  };
  if (container) container.scrollTo(options);
  else window.scrollTo(options);
}

/** Within this many pixels of the top counts as "at the top". */
export const TOP_THRESHOLD_PX = 8;
/** How long the scroll-to-top button stays after the last scroll. */
export const SCROLL_TO_TOP_VISIBLE_MS = 2000;

/**
 * True for `SCROLL_TO_TOP_VISIBLE_MS` after each scroll that leaves the
 * view away from the top; false at the top, and once that time has passed
 * with no further scroll. `anchorRef` must sit inside the scroll container.
 */
export function useRecentlyScrolled(
  anchorRef: RefObject<Element | null>,
): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const container = findScrollContainer(anchorRef.current);
    const target = scrollTarget(container);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      if (scrollTopOf(container) <= TOP_THRESHOLD_PX) {
        setActive(false);
        return;
      }
      setActive(true);
      timer = setTimeout(() => setActive(false), SCROLL_TO_TOP_VISIBLE_MS);
    };
    target.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      target.removeEventListener('scroll', onScroll);
    };
  }, [anchorRef]);

  return active;
}

/**
 * For a bar pinned to the bottom of the screen with `position: sticky`
 * (`hidden` below): reports whether it should slide out of view.
 *
 * A sticky bar only *floats* while its natural place — the end of
 * `content` (the element the bar ends) — is still below the visible area. While floating, it is
 * hidden until the user scrolls down and hidden again as soon as they
 * scroll back up; once its natural place is on screen it just sits there,
 * always visible. Focus also reveals it, so a keyboard user tabbing to it
 * is never left with an invisible control.
 */
export function useBottomBarVisibility(content: Element | null): {
  floating: boolean;
  hidden: boolean;
  reveal: () => void;
} {
  const [scrollingDown, setScrollingDown] = useState(false);
  const [floating, setFloating] = useState(false);
  const lastTop = useRef(0);
  const down = useRef(false);

  useEffect(() => {
    if (!content) return;
    const container = findScrollContainer(content);
    const target = scrollTarget(container);
    const measure = () => {
      const viewportBottom = container
        ? container.getBoundingClientRect().bottom
        : window.innerHeight;
      setFloating(content.getBoundingClientRect().bottom > viewportBottom + 1);
    };
    const onScroll = () => {
      const top = scrollTopOf(container);
      const delta = top - lastTop.current;
      if (Math.abs(delta) >= 2) {
        down.current = delta > 0;
        setScrollingDown(down.current);
        lastTop.current = top;
      }
      measure();
    };
    lastTop.current = scrollTopOf(container);
    measure();
    target.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    // Content grows/shrinks without any scroll (a set is added, a block
    // collapses) — keep `floating` honest.
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(measure);
    observer?.observe(content);
    return () => {
      target.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [content]);

  return {
    floating,
    hidden: floating && !scrollingDown,
    reveal: () => {
      down.current = true;
      setScrollingDown(true);
    },
  };
}
