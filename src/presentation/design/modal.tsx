/**
 * The app's one modal shell (ADR-0023): a titled dialog, centred on wide
 * screens and a drawer rising from the bottom edge on phones. Escape and a
 * click on the backdrop close it, Tab stays inside it, and focus returns to
 * whatever had it before. Portalled to `<body>` so no pinned header's
 * stacking context can cover it.
 */
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useIsPhone } from './use-is-phone';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface ModalProps {
  /** The visible heading. */
  title: string;
  /** Accessible name, when it should say more than the heading does. */
  label?: string;
  role?: 'dialog' | 'alertdialog';
  onClose: () => void;
  /** What to focus on open; the dialog itself when omitted and nothing
   * inside used `autoFocus`. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/** An on-screen keyboard covers the bottom of the layout viewport. The
 * drawer keeps reaching the screen's edge behind it, so the page never shows
 * through, and learns how much is covered to keep its content above. */
function useKeyboardInsets(
  ref: RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const node = ref.current;
    if (!enabled || !viewport || !node) return;
    const fit = () => {
      const covered =
        document.documentElement.clientHeight -
        viewport.offsetTop -
        viewport.height;
      node.style.setProperty('--viewport-top', `${viewport.offsetTop}px`);
      node.style.setProperty('--keyboard-inset', `${Math.max(0, covered)}px`);
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
      node.style.removeProperty('--viewport-top');
      node.style.removeProperty('--keyboard-inset');
    };
  }, [ref, enabled]);
}

/** Whether something between `from` and `root` can scroll up or down. */
function hasScrollableAncestor(from: Element | null, root: Element): boolean {
  for (let node = from; node && node !== root; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight
    ) {
      return true;
    }
  }
  return false;
}

/** iOS Safari can still drag the page behind a drawer despite
 * `overflow: hidden`, so a swipe with nothing to scroll is cancelled. */
function useTouchScrollLock(
  ref: RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const backdrop = ref.current;
    if (!enabled || !backdrop) return;
    const block = (event: TouchEvent) => {
      // Two fingers are a pinch to zoom, which stays available.
      if (event.touches.length > 1) return;
      if (!hasScrollableAncestor(event.target as Element, backdrop)) {
        event.preventDefault();
      }
    };
    backdrop.addEventListener('touchmove', block, { passive: false });
    return () => backdrop.removeEventListener('touchmove', block);
  }, [ref, enabled]);
}

export function Modal({
  title,
  label,
  role = 'dialog',
  onClose,
  initialFocusRef,
  children,
}: ModalProps) {
  const drawer = useIsPhone();
  const backdropRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Read during render: an `autoFocus` child moves focus during commit,
  // before any effect could capture the opener.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useKeyboardInsets(backdropRef, drawer);
  useTouchScrollLock(backdropRef, drawer);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.contains(document.activeElement)) {
      (initialFocusRef?.current ?? dialog).focus();
    }
    return () => {
      // Still connected means StrictMode's effect replay, not a close. And
      // focus the closing action already placed elsewhere is left alone.
      const active = document.activeElement;
      if (dialog.isConnected || (active && active !== document.body)) return;
      if (opener?.isConnected) opener.focus();
    };
  }, [opener, initialFocusRef]);

  // New content (edit → delete) can remove the focused control. Focus would
  // fall to <body>, out of reach of Escape and the Tab trap.
  useEffect(() => {
    if (document.activeElement === document.body) dialogRef.current?.focus();
  });

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    // The dialog itself holds focus on open when nothing inside asked for it.
    const atStart =
      document.activeElement === first ||
      document.activeElement === dialogRef.current;
    if (event.shiftKey && atStart) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return createPortal(
    <div
      ref={backdropRef}
      className={`dialog-backdrop${drawer ? ' dialog-backdrop--drawer' : ''}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        className={`card dialog${drawer ? ' dialog--drawer' : ''}`}
        role={role}
        aria-modal="true"
        aria-label={label ?? title}
        tabIndex={-1}
      >
        <h2 className="dialog__title">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}
