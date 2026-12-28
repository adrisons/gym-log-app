import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ScrollScrubber } from '@/presentation/design/scroll-scrubber';

/** jsdom lays nothing out: a 500px view over a 2000px list of two groups. */
function rect(top: number, height = 0): DOMRect {
  return { top, height, bottom: top + height } as DOMRect;
}

function renderList() {
  render(
    <div className="app-shell__content" data-testid="scroller">
      <ul>
        <li data-scrub-label="December 2026">a</li>
        <li data-scrub-label="November 2026">b</li>
      </ul>
      <ScrollScrubber />
    </div>,
  );
  const scroller = screen.getByTestId('scroller');
  Object.defineProperties(scroller, {
    clientHeight: { configurable: true, value: 500 },
    scrollHeight: { configurable: true, value: 2000 },
  });
  scroller.getBoundingClientRect = () => rect(0, 500);
  [0, 1000].forEach((offset, index) => {
    scroller.querySelectorAll('li')[index]!.getBoundingClientRect = () =>
      rect(offset - scroller.scrollTop);
  });
  return scroller;
}

function scrollTo(scroller: HTMLElement, top: number) {
  scroller.scrollTop = top;
  fireEvent.scroll(scroller);
}

describe('ScrollScrubber (ADR-0024)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is not shown before the user scrolls', () => {
    renderList();
    expect(screen.queryByTestId('scroll-scrubber')).not.toBeInTheDocument();
  });

  it('names the group being read and changes as the list scrolls', () => {
    const scroller = renderList();
    scrollTo(scroller, 100);
    expect(screen.getByTestId('scroll-scrubber')).toHaveTextContent(
      'December 2026',
    );
    scrollTo(scroller, 900);
    expect(screen.getByTestId('scroll-scrubber')).toHaveTextContent(
      'November 2026',
    );
  });

  it('starts its track under a header pinned inside the list', () => {
    const scroller = renderList();
    const header = document.createElement('header');
    header.className = 'app-header';
    Object.defineProperty(header, 'offsetHeight', { value: 69 });
    scroller.prepend(header);
    scrollTo(scroller, 100);
    expect(screen.getByTestId('scroll-scrubber').parentElement).toHaveStyle({
      top: '69px',
    });
  });

  it('leaves half a second after the list stops moving', () => {
    const scroller = renderList();
    scrollTo(scroller, 100);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.getByTestId('scroll-scrubber')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.queryByTestId('scroll-scrubber')).not.toBeInTheDocument();
  });

  it('scrolls the list when dragged, and stays while held', () => {
    const scroller = renderList();
    scrollTo(scroller, 0);
    const thumb = screen.getByTestId('scroll-scrubber');
    thumb.getBoundingClientRect = () => rect(0, 50);
    Object.defineProperty(thumb, 'offsetHeight', { value: 50 });
    thumb.parentElement!.getBoundingClientRect = () => rect(0, 450);

    fireEvent.pointerDown(thumb, { clientY: 10 });
    fireEvent.pointerMove(thumb, { clientY: 210 });
    // Half of the 400px travel, so half of the 1500px of overflow.
    expect(scroller.scrollTop).toBe(750);

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(thumb).toBeInTheDocument();
    fireEvent.pointerUp(thumb);
    act(() => {
      vi.advanceTimersByTime(550);
    });
    expect(thumb).not.toBeInTheDocument();
  });

  it('ignores a second finger while one is dragging', () => {
    const scroller = renderList();
    scrollTo(scroller, 0);
    const thumb = screen.getByTestId('scroll-scrubber');
    thumb.getBoundingClientRect = () => rect(0, 50);
    Object.defineProperty(thumb, 'offsetHeight', { value: 50 });
    thumb.parentElement!.getBoundingClientRect = () => rect(0, 450);

    fireEvent.pointerDown(thumb, { pointerId: 1, clientY: 10 });
    fireEvent.pointerDown(thumb, { pointerId: 2, clientY: 40 });
    fireEvent.pointerMove(thumb, { pointerId: 2, clientY: 400 });
    fireEvent.pointerUp(thumb, { pointerId: 2 });
    expect(scroller.scrollTop).toBe(0);

    fireEvent.pointerMove(thumb, { pointerId: 1, clientY: 210 });
    expect(scroller.scrollTop).toBe(750);
  });
});
