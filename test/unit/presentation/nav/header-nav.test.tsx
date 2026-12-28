import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HeaderNav } from '@/presentation/nav/header-nav';
import { createPortal } from 'react-dom';
import {
  ScreenTitleProvider,
  useScreenHeaderActions,
  useSetScreenTitle,
} from '@/presentation/nav/screen-title';

describe('HeaderNav', () => {
  it('renders a closed menu behind a right-aligned hamburger button', () => {
    render(
      <MemoryRouter>
        <HeaderNav />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Menu' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('renders no title when nothing has registered one (e.g. outside a ScreenTitleProvider)', () => {
    render(
      <MemoryRouter>
        <HeaderNav />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it("shows the current screen's title, registered via useSetScreenTitle, to the left of the menu button", () => {
    function Screen() {
      useSetScreenTitle('Insights');
      return null;
    }
    render(
      <MemoryRouter>
        <ScreenTitleProvider>
          <HeaderNav />
          <Screen />
        </ScreenTitleProvider>
      </MemoryRouter>,
    );
    expect(
      screen.getByRole('heading', { name: 'Insights' }),
    ).toBeInTheDocument();
  });

  it('renders no back arrow when nothing has registered one', () => {
    render(
      <MemoryRouter>
        <ScreenTitleProvider>
          <HeaderNav />
        </ScreenTitleProvider>
      </MemoryRouter>,
    );
    expect(
      screen.queryByRole('link', { name: 'Back' }),
    ).not.toBeInTheDocument();
  });

  it("renders a back arrow linking to the registered route when a screen sets one via useSetScreenTitle's second argument (ADR-0014)", () => {
    function Screen() {
      useSetScreenTitle('Session', '/diary');
      return null;
    }
    render(
      <MemoryRouter>
        <ScreenTitleProvider>
          <HeaderNav />
          <Screen />
        </ScreenTitleProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute(
      'href',
      '/diary',
    );
  });

  it("does not navigate when a screen's backGuard (useSetScreenTitle's third argument) returns false", () => {
    function Screen() {
      useSetScreenTitle('Session', '/diary', () => false);
      return <p>Session screen</p>;
    }
    render(
      <MemoryRouter initialEntries={['/diary/s1']}>
        <ScreenTitleProvider>
          <HeaderNav />
          <Routes>
            <Route path="/diary" element={<p>Diary screen</p>} />
            <Route path="/diary/:id" element={<Screen />} />
          </Routes>
        </ScreenTitleProvider>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(screen.getByText('Session screen')).toBeInTheDocument();
    expect(screen.queryByText('Diary screen')).not.toBeInTheDocument();
  });

  it("navigates when a screen's backGuard returns true", () => {
    function Screen() {
      useSetScreenTitle('Session', '/diary', () => true);
      return <p>Session screen</p>;
    }
    render(
      <MemoryRouter initialEntries={['/diary/s1']}>
        <ScreenTitleProvider>
          <HeaderNav />
          <Routes>
            <Route path="/diary" element={<p>Diary screen</p>} />
            <Route path="/diary/:id" element={<Screen />} />
          </Routes>
        </ScreenTitleProvider>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(screen.getByText('Diary screen')).toBeInTheDocument();
  });

  it('opens the menu with exactly Diary, Insights, Exercises, Settings — no Search (ADR-0043, spec 006 FR-001/006)', () => {
    render(
      <MemoryRouter>
        <HeaderNav />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));

    const menu = screen.getByRole('navigation', { name: 'Primary' });
    const items = screen.getAllByRole('link');
    expect(items).toHaveLength(4);
    for (const name of ['Diary', 'Insights', 'Exercises', 'Settings']) {
      expect(
        screen.getByRole('link', { name: new RegExp(name) }),
      ).toBeInTheDocument();
    }
    expect(
      screen.queryByRole('link', { name: /search/i }),
    ).not.toBeInTheDocument();
    expect(menu).toBeInTheDocument();
  });

  it('marks "Diary" active on a nested diary route', () => {
    render(
      <MemoryRouter initialEntries={['/diary/session-1']}>
        <HeaderNav />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('link', { name: /diary/i })).toHaveClass(
      'header-nav__item--active',
    );
  });

  it('closes on Escape and returns focus to the toggle', () => {
    render(
      <MemoryRouter>
        <HeaderNav />
      </MemoryRouter>,
    );
    const toggle = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(toggle);
    expect(screen.getByRole('navigation')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it('closes when choosing a destination', () => {
    render(
      <MemoryRouter>
        <HeaderNav />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('link', { name: /insights/i }));
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('marks the current screen, and keeps focus when it is chosen again (spec 019 FR-002)', () => {
    render(
      <MemoryRouter initialEntries={['/insights']}>
        <HeaderNav />
      </MemoryRouter>,
    );
    const toggle = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(toggle);
    const current = screen.getByRole('link', { name: /insights/i });
    expect(current).toHaveAttribute('aria-current', 'page');

    fireEvent.click(current);
    expect(toggle).toHaveFocus();
  });

  it('closes on an outside click', () => {
    render(
      <div>
        <MemoryRouter>
          <HeaderNav />
        </MemoryRouter>
        <button type="button">Elsewhere</button>
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('navigation')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it("hides the app menu and exposes a slot for the screen's own actions while a screen uses useScreenHeaderActions (ADR-0019)", () => {
    function Screen() {
      const slot = useScreenHeaderActions();
      return slot
        ? createPortal(<button type="button">Screen action</button>, slot)
        : null;
    }
    const { unmount } = render(
      <MemoryRouter>
        <ScreenTitleProvider>
          <HeaderNav />
          <Screen />
        </ScreenTitleProvider>
      </MemoryRouter>,
    );

    expect(
      screen.queryByRole('button', { name: 'Menu' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Screen action' }),
    ).toBeInTheDocument();
    unmount();
  });

  it('brings the app menu back once that screen unmounts', () => {
    function Screen() {
      useScreenHeaderActions();
      return null;
    }
    function Harness({ show }: { show: boolean }) {
      return (
        <MemoryRouter>
          <ScreenTitleProvider>
            <HeaderNav />
            {show && <Screen />}
          </ScreenTitleProvider>
        </MemoryRouter>
      );
    }
    const { rerender } = render(<Harness show />);
    expect(
      screen.queryByRole('button', { name: 'Menu' }),
    ).not.toBeInTheDocument();
    rerender(<Harness show={false} />);
    expect(screen.getByRole('button', { name: 'Menu' })).toBeInTheDocument();
  });
});
