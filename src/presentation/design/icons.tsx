/**
 * The app's one icon set (docs/design.md §1.2: "line icons only,
 * consistent stroke weight, on a fixed grid"). Every icon shares the same
 * 24x24 grid, 1.5 stroke (heavier for the plus and check in buttons and for the "⋮"), round caps/joins — hand-drawn rather than
 * pulled from a library, so the whole set reads as one family instead of
 * whatever a third-party set happened to ship.
 *
 * Every icon is `aria-hidden` and purely decorative: docs/design.md §1.2
 * and requirements.md §7.4 both require a word alongside any icon-carried
 * meaning, so the accessible name always lives on the surrounding button/
 * label, never on the icon itself.
 */
import type { SVGProps } from 'react';

export type IconName =
  | 'plus'
  | 'pencil'
  | 'trash'
  | 'chevron-up'
  | 'chevron-down'
  | 'chevron-right'
  | 'arrow-left'
  | 'move-to'
  | 'sliders'
  | 'more-vertical'
  | 'close'
  | 'check'
  | 'calendar'
  | 'dumbbell'
  | 'book'
  | 'search'
  | 'chart'
  | 'list'
  | 'menu'
  | 'copy'
  | 'undo';

const PATHS: Record<IconName, string> = {
  plus: 'M12 5v14M5 12h14',
  pencil: 'M4 20h4L19 9l-4-4L4 16v4Z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  'chevron-up': 'm6 15 6-6 6 6',
  'chevron-down': 'm6 9 6 6 6-6',
  'chevron-right': 'm9 6 6 6-6 6',
  'arrow-left': 'M20 12H4m6-6-6 6 6 6',
  'move-to': 'M4 12h14m-6-6 6 6-6 6',
  sliders:
    'M6 4v7M6 15v5M12 4v11M12 19v1M18 4v2M18 10v10M4 11h4M10 15h4M16 6h4',
  'more-vertical': 'M12 5v.01M12 12v.01M12 19v.01',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm4 12 5 5L20 6',
  calendar: 'M4 6h16v14H4zM4 10h16M8 4v4M16 4v4',
  dumbbell: 'M6 7v10M6 12h12M18 7v10',
  book: 'M12 7c-1.5-1.5-4-2-8-2v13c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2V5c-4 0-6.5.5-8 2Zv13',
  search: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Zm9 2-4-4',
  chart: 'M5 20v-9M12 20V4M19 20v-7',
  list: 'M4 6h16M4 12h16M4 18h16',
  menu: 'M3 8h18M3 16h18',
  copy: 'M9 9h11v11H9zM5 15V4h10',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
};

/** The glyphs inside buttons are drawn heavier than the navigation ones, and
 * the "⋮" heavier still: three dots vanish at a line's weight. */
const STROKE: Partial<Record<IconName, number>> = {
  plus: 2.2,
  check: 2.2,
  'more-vertical': 3,
};

export interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 20, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={STROKE[name] ?? 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
