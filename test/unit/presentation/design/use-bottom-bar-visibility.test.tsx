import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { useBottomBarVisibility } from '@/presentation/design/scroll';

/** jsdom has no layout, so the geometry the hook reads is stubbed. */
function Harness() {
  const [content, setContent] = useState<HTMLElement | null>(null);
  const bar = useBottomBarVisibility(content);
  return (
    <div className="app-shell__content" data-testid="scroller">
      <main ref={setContent} data-testid="content">
        <button type="button" onFocus={bar.reveal}>
          Bar
        </button>
        <output data-testid="state">
          {bar.floating ? 'floating' : 'resting'}-
          {bar.hidden ? 'hidden' : 'shown'}
        </output>
      </main>
    </div>
  );
}

function stubBottoms(contentBottom: number, viewportBottom: number) {
  screen.getByTestId('content').getBoundingClientRect = () =>
    ({ bottom: contentBottom }) as DOMRect;
  screen.getByTestId('scroller').getBoundingClientRect = () =>
    ({ bottom: viewportBottom }) as DOMRect;
}

function scrollTo(top: number) {
  const scroller = screen.getByTestId('scroller');
  scroller.scrollTop = top;
  fireEvent.scroll(scroller);
}

const state = () => screen.getByTestId('state').textContent;

describe('useBottomBarVisibility (ADR-0020)', () => {
  it('stays shown while its natural place is already on screen', () => {
    render(<Harness />);
    stubBottoms(600, 800);
    scrollTo(0);
    scrollTo(50);
    scrollTo(20);
    expect(state()).toBe('resting-shown');
  });

  it('floats hidden at first, appears on scroll down and hides again on scroll up', () => {
    render(<Harness />);
    stubBottoms(2000, 800);
    scrollTo(0);
    expect(state()).toBe('floating-hidden');

    scrollTo(300);
    expect(state()).toBe('floating-shown');

    scrollTo(150);
    expect(state()).toBe('floating-hidden');
  });

  it('is revealed by keyboard focus even while hidden', () => {
    render(<Harness />);
    stubBottoms(2000, 800);
    scrollTo(0);
    expect(state()).toBe('floating-hidden');

    fireEvent.focus(screen.getByRole('button', { name: 'Bar' }));
    expect(state()).toBe('floating-shown');
  });
});
