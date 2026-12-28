/**
 * Primary navigation (ADR-0043 — supersedes the always-visible `BottomNav`
 * bar): a slim header, present on every `AppShell` route (never
 * `LoggingShell` — the logging form is reached from the diary's own FAB,
 * not this menu, `docs/design.md` §6), with a single right-aligned
 * hamburger button that discloses a list of links to the destinations the
 * project owner asked to keep here: Diary, Insights, Exercises, and
 * (spec 006 FR-001/006) Settings — the screen closing v1
 * (`docs/agent-brief.md` Phase 6) needs a reachable entry point, and this
 * menu is this app's one navigation surface outside the logging FAB.
 * Exercise search-by-catalogue (`/search`) deliberately has no entry here
 * anymore — it stays routable (linked from a session's own exercises and
 * from Insights cards), it just isn't one of this menu's items, now
 * that the diary's own search (FR-6) covers "find a session by exercise".
 *
 * It is a plain navigation list, not an ARIA `menu`: that pattern promises
 * arrow-key focus, which links don't have (ADR-0046).
 *
 * The menu closes on: choosing a destination (`NavLink`'s own `onClick`),
 * Escape, or a click/focus outside it — the last two via one
 * document-level listener attached only while open, removed again on
 * close so a closed menu costs nothing. Focus returns to the hamburger
 * button on every close path except "chose a destination", where the
 * browser's own navigation already moves focus meaningfully elsewhere.
 *
 * Also renders the current screen's own title (`useScreenTitle`,
 * `screen-title.tsx`) to the left of the menu button — design-refinement
 * request to save the vertical space each screen's own `<h1>` used to take.
 *
 * ADR-0014: a screen registering a `backTo` route (`useScreenBackTo`) gets
 * a back arrow rendered before the title, reusing the same rotated
 * `chevron-right` glyph `LoggingScreen`'s own "‹ Diary" link already uses
 * for "back" — one visual vocabulary for the gesture across the app,
 * rather than a second icon meaning the same thing.
 *
 * ADR-0019: a screen that registers its own header actions
 * (`useScreenHeaderActions`) replaces the hamburger and its dropdown with
 * an empty slot the screen portals into — the app menu is simply not
 * rendered on that screen.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { EditableTitle } from '@/presentation/design/editable-title';
import { Icon } from '@/presentation/design/icons';
import type { IconName } from '@/presentation/design/icons';
import {
  useScreenBackGuard,
  useScreenBackTo,
  useScreenMenuHidden,
  useScreenTitle,
  useScreenTitleRename,
  useSetHeaderActionsSlot,
} from './screen-title';
import './header-nav.css';

const DESTINATIONS: { to: string; label: string; icon: IconName }[] = [
  { to: '/diary', label: 'Diary', icon: 'book' },
  { to: '/insights', label: 'Insights', icon: 'chart' },
  { to: '/exercises', label: 'Exercises', icon: 'list' },
  { to: '/settings', label: 'Settings', icon: 'sliders' },
];

export function HeaderNav() {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const { pathname } = useLocation();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const title = useScreenTitle();
  const titleRename = useScreenTitleRename();
  const backTo = useScreenBackTo();
  const backGuard = useScreenBackGuard();
  const menuHidden = useScreenMenuHidden();
  const setActionsSlot = useSetHeaderActionsSlot();

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        !menuRef.current?.contains(target) &&
        !buttonRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <header className="app-header">
      {backTo && (
        <Link
          to={backTo}
          className="icon-button icon-button--leading"
          aria-label="Back"
          onClick={(event) => {
            if (backGuard && !backGuard()) event.preventDefault();
          }}
        >
          <Icon name="arrow-left" size={24} />
        </Link>
      )}
      {title && (
        <h1 className="app-header__title">
          {titleRename ? (
            <EditableTitle text={title} {...titleRename} />
          ) : (
            title
          )}
        </h1>
      )}
      {menuHidden && (
        <div ref={setActionsSlot} className="header-nav__actions" />
      )}
      {!menuHidden && (
        <button
          ref={buttonRef}
          type="button"
          className="icon-button icon-button--plain"
          aria-label="Menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => setOpen((current) => !current)}
        >
          <Icon name="menu" size={24} />
        </button>
      )}
      {!menuHidden && open && (
        <nav
          ref={menuRef}
          id={menuId}
          className="header-nav__menu"
          aria-label="Primary"
        >
          <ul className="list">
            {DESTINATIONS.map((destination) => (
              <li key={destination.to}>
                <NavLink
                  to={destination.to}
                  className={({ isActive }) =>
                    `header-nav__item${isActive ? ' header-nav__item--active' : ''}`
                  }
                  onClick={() => {
                    setOpen(false);
                    // No screen change to move focus for us.
                    if (destination.to === pathname) buttonRef.current?.focus();
                  }}
                >
                  <Icon name={destination.icon} />
                  <span>{destination.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
