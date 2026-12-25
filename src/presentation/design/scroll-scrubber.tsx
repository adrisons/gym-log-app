/**
 * ADR-0024: the scroll handle for long lists (diary, exercises), after the
 * iPhone Photos app. While the list scrolls, a handle rides the right edge
 * with a label naming where the reader is; dragging it moves through the
 * whole list. Each row states its own label in `data-scrub-label`, in the
 * order shown.
 *
 * It only mirrors the native scroll position, so it is hidden from assistive
 * technology and is not a tab stop: keyboard and screen-reader users keep the
 * container's own scrolling.
 */
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { Icon } from './icons';
import { findScrollContainer } from './scroll';
import './scroll-scrubber.css';

/** How long the handle stays after the last scroll or drag. */
export const SCRUBBER_VISIBLE_MS = 1500;
/** A list that overflows by less than this needs no handle. */
export const SCRUBBER_MIN_OVERFLOW_PX = 120;

interface Position {
  /** 0 at the top of the list, 1 at the bottom. */
  progress: number;
  label: string;
  /** Where the container starts on screen; the track begins there. */
  top: number;
}

/**
 * The label of the last row starting at or above a probe line that moves down
 * the visible area as the list scrolls — so both the first and the last label
 * can be reached, even when the last group is shorter than the screen.
 */
function labelAt(container: HTMLElement, progress: number): string {
  const rows = container.querySelectorAll<HTMLElement>('[data-scrub-label]');
  const probe =
    container.getBoundingClientRect().top + progress * container.clientHeight;
  let low = 0;
  let high = rows.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (rows[middle]!.getBoundingClientRect().top <= probe) low = middle;
    else high = middle - 1;
  }
  return rows[low]?.dataset.scrubLabel ?? '';
}

function readPosition(container: HTMLElement): Position | null {
  const overflow = container.scrollHeight - container.clientHeight;
  if (overflow < SCRUBBER_MIN_OVERFLOW_PX) return null;
  const progress = Math.min(1, Math.max(0, container.scrollTop / overflow));
  const label = labelAt(container, progress);
  if (!label) return null;
  // The track starts under the header pinned inside the container.
  const header = container.querySelector<HTMLElement>(':scope > .app-header');
  const top =
    container.getBoundingClientRect().top + (header?.offsetHeight ?? 0);
  return { progress, label, top };
}

export function ScrollScrubber() {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  /** While dragging: the pointer that holds the handle, and how far below the
   * handle's top it grabbed it. Other pointers are ignored meanwhile. */
  const grabRef = useRef<{ pointerId: number; offset: number } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [position, setPosition] = useState<Position | null>(null);
  const [dragging, setDragging] = useState(false);

  function hideLater() {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (grabRef.current === null) setPosition(null);
    }, SCRUBBER_VISIBLE_MS);
  }

  useEffect(() => {
    const container = findScrollContainer(anchorRef.current);
    if (!container) return;
    const onScroll = () => {
      setPosition(readPosition(container));
      hideLater();
    };
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timerRef.current);
      container.removeEventListener('scroll', onScroll);
    };
  }, []);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    if (grabRef.current !== null) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    grabRef.current = {
      pointerId: event.pointerId,
      offset: event.clientY - event.currentTarget.getBoundingClientRect().top,
    };
    clearTimeout(timerRef.current);
    setDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const container = findScrollContainer(anchorRef.current);
    const track = trackRef.current;
    const grab = grabRef.current;
    if (grab?.pointerId !== event.pointerId || !container || !track) return;
    const bounds = track.getBoundingClientRect();
    const travel = bounds.height - event.currentTarget.offsetHeight;
    if (travel <= 0) return;
    const progress = Math.min(
      1,
      Math.max(0, (event.clientY - grab.offset - bounds.top) / travel),
    );
    container.scrollTop =
      progress * (container.scrollHeight - container.clientHeight);
  }

  function handlePointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (grabRef.current?.pointerId !== event.pointerId) return;
    grabRef.current = null;
    setDragging(false);
    hideLater();
  }

  return (
    <span ref={anchorRef} className="scroll-scrubber__anchor">
      {position && (
        <div
          ref={trackRef}
          className={`scroll-scrubber${dragging ? ' scroll-scrubber--dragging' : ''}`}
          style={{ top: position.top }}
          aria-hidden="true"
        >
          <div
            className="scroll-scrubber__thumb"
            data-testid="scroll-scrubber"
            // Percentages of the track, less the handle's own height.
            style={{
              top: `${position.progress * 100}%`,
              transform: `translateY(-${position.progress * 100}%)`,
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onLostPointerCapture={handlePointerEnd}
          >
            <span className="scroll-scrubber__label">{position.label}</span>
            <span className="scroll-scrubber__grip">
              <Icon name="chevron-up" />
              <Icon name="chevron-down" />
            </span>
          </div>
        </div>
      )}
    </span>
  );
}
