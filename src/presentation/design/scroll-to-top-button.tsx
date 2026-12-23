/**
 * ADR-0020: a floating "back to top" button for long lists (diary,
 * exercises). Appears only after the user scrolls, stays for two seconds,
 * then goes away until the next scroll — and never shows while the list is
 * already at the top. Place it anywhere inside the screen: the invisible
 * anchor it renders is how it finds the scroll container.
 */
import { useRef } from 'react';
import { Icon } from './icons';
import {
  findScrollContainer,
  scrollToTop,
  useRecentlyScrolled,
} from './scroll';
import './scroll-to-top-button.css';

export function ScrollToTopButton() {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const visible = useRecentlyScrolled(anchorRef);

  return (
    <span ref={anchorRef} className="scroll-to-top__anchor">
      {visible && (
        <button
          type="button"
          className="scroll-to-top"
          aria-label="Scroll to top"
          onClick={() => scrollToTop(findScrollContainer(anchorRef.current))}
        >
          <Icon name="chevron-up" />
        </button>
      )}
    </span>
  );
}
