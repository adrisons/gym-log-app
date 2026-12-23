import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ScrollToTopButton } from '@/presentation/design/scroll-to-top-button';

function renderInContainer() {
  const view = render(
    <div className="app-shell__content" data-testid="scroller">
      <ScrollToTopButton />
    </div>,
  );
  return { ...view, scroller: screen.getByTestId('scroller') };
}

function scrollTo(scroller: HTMLElement, top: number) {
  scroller.scrollTop = top;
  fireEvent.scroll(scroller);
}

describe('ScrollToTopButton (ADR-0020)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is not shown before the user scrolls', () => {
    renderInContainer();
    expect(
      screen.queryByRole('button', { name: 'Scroll to top' }),
    ).not.toBeInTheDocument();
  });

  it('appears after a scroll away from the top and disappears two seconds later', () => {
    const { scroller } = renderInContainer();
    scrollTo(scroller, 400);
    expect(
      screen.getByRole('button', { name: 'Scroll to top' }),
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(
      screen.getByRole('button', { name: 'Scroll to top' }),
    ).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(
      screen.queryByRole('button', { name: 'Scroll to top' }),
    ).not.toBeInTheDocument();
  });

  it('stays for two seconds after the *last* scroll, not the first', () => {
    const { scroller } = renderInContainer();
    scrollTo(scroller, 400);
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    scrollTo(scroller, 600);
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(
      screen.getByRole('button', { name: 'Scroll to top' }),
    ).toBeInTheDocument();
  });

  it('is never shown once the list is back at the top', () => {
    const { scroller } = renderInContainer();
    scrollTo(scroller, 400);
    expect(
      screen.getByRole('button', { name: 'Scroll to top' }),
    ).toBeInTheDocument();
    scrollTo(scroller, 0);
    expect(
      screen.queryByRole('button', { name: 'Scroll to top' }),
    ).not.toBeInTheDocument();
  });

  it('scrolls its container back to the top when pressed', () => {
    const { scroller } = renderInContainer();
    const scrollToSpy = vi.fn();
    scroller.scrollTo = scrollToSpy as unknown as typeof scroller.scrollTo;
    scrollTo(scroller, 400);

    fireEvent.click(screen.getByRole('button', { name: 'Scroll to top' }));

    expect(scrollToSpy).toHaveBeenCalledWith(
      expect.objectContaining({ top: 0 }),
    );
  });
});
