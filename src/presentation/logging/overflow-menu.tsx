/**
 * A small "⋮" disclosure popover for a card's secondary actions
 * (docs/design.md §2 "secondary actions are present but visually
 * quieter") — keyboard operable (Escape closes it, the trigger is a plain
 * button) and not hover-only, per §5/§7.4. Each item is expected to be a
 * `.button` the caller renders as a child. The menu closes on
 * Escape or an outside click/tap, not on every click inside it — a child
 * can be a `<select>` (ExerciseEntryCard's "move to block"), and closing
 * mid-interaction with a native form control would drop the interaction
 * entirely.
 *
 * On phones the same items open in the shared bottom drawer (ADR-0023),
 * which closes as soon as one of them is used.
 *
 * Deliberately NOT an ARIA `menu`/`menuitem` widget: that pattern requires
 * arrow-key roving focus and forbids ordinary interactive descendants like
 * the `<select>` above, neither of which this component provides. It is a
 * disclosure exposing ordinary, individually tab-reachable buttons — the
 * plain, correct choice given what's actually implemented.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '@/presentation/design/icons';
import { Modal } from '@/presentation/design/modal';
import { useIsPhone } from '@/presentation/design/use-is-phone';
import './logging.css';

export interface OverflowMenuProps {
  label: string;
  /** The drawer's heading on phones: what these actions act on. */
  title: string;
  children: ReactNode;
  className?: string;
}

export function OverflowMenu({
  label,
  title,
  children,
  className,
}: OverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const isPhone = useIsPhone();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // The drawer is portalled outside this container and has its own
    // backdrop to close it.
    if (!open || isPhone) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open, isPhone]);

  function closeDrawer() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div
      ref={containerRef}
      className={`overflow-menu${className ? ` ${className}` : ''}`}
      onKeyDown={(event) => {
        // Escape removes whichever child had focus (the popover itself
        // unmounts), which would otherwise drop keyboard focus to
        // <body> — return it to the trigger instead.
        if (event.key === 'Escape') {
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="button overflow-menu__trigger"
        aria-expanded={open}
        aria-label={label}
        onClick={(event) => {
          // Safari doesn't focus a tapped button, and a dialog opened from
          // this menu returns focus to whatever had it.
          event.currentTarget.focus();
          setOpen((current) => !current);
        }}
      >
        <Icon name="more-vertical" />
      </button>
      {open && !isPhone && (
        <div role="group" aria-label={label} className="overflow-menu__list">
          {children}
        </div>
      )}
      {open && isPhone && (
        <Modal title={title} label={label} onClose={closeDrawer}>
          {/* Each item's own handler has already run by the time these see
              the event. */}
          <div
            role="group"
            aria-label={label}
            className="overflow-menu__list overflow-menu__list--drawer"
            onClick={(event) => {
              const button = (event.target as Element).closest('button');
              if (button && !button.disabled) closeDrawer();
            }}
            onChange={closeDrawer}
          >
            {children}
          </div>
          <button type="button" className="button" onClick={closeDrawer}>
            Cancel
          </button>
        </Modal>
      )}
    </div>
  );
}
