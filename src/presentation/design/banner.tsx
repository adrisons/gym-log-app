/** A strip across the screen: one message and what to do about it. It never
 * covers anything nor waits for an answer. */
import type { ReactNode } from 'react';
import './banner.css';

export interface BannerProps {
  /** Names the banner for assistive technology. */
  label: string;
  /** `alert` interrupts a screen reader; keep it for something lost. */
  role?: 'status' | 'alert';
  /** Stays under the header while the page scrolls. */
  pinned?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}

export function Banner({
  label,
  role = 'status',
  pinned = false,
  actions,
  children,
}: BannerProps) {
  return (
    <div
      className={`banner${pinned ? ' banner--pinned' : ''}`}
      role={role}
      aria-label={label}
    >
      <div className="banner__message">{children}</div>
      {actions && <div className="banner__actions">{actions}</div>}
    </div>
  );
}
