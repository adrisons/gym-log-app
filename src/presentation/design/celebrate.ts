/**
 * The acknowledgement after logging a workout (ADR-0025): confetti shot out
 * of the button that saved it, falling over the whole screen and gone within
 * `CELEBRATION_MS`. Mounted on `<body>` and driven from JS, so it outlives
 * the screen change that saving triggers, and removes itself.
 *
 * The words are always there for assistive tech; under reduced motion there
 * is no confetti and they are shown instead (docs/design.md §4.3).
 */
import { prefersReducedMotion } from './motion';
import { CELEBRATION_MS } from './tokens';

const PIECES = 120;
const TONES = ['accent', 'highlight', 'accent-soft', 'highlight-soft'] as const;
/** Share of the lifetime spent shooting up; the rest is the fall. */
const APEX_AT = 0.3;

export interface Point {
  x: number;
  y: number;
}

function launch(piece: HTMLElement, origin: Point): void {
  // jsdom has no Web Animations API.
  if (typeof piece.animate !== 'function') return;
  const { innerWidth: width, innerHeight: height } = window;
  // Where this piece peaks and lands: anywhere across the screen.
  const peakX = Math.random() * width - origin.x;
  const peakY = Math.random() * height * 0.75 - origin.y;
  const driftX = peakX + (Math.random() - 0.5) * width * 0.15;
  const fallY = peakY + height * (0.2 + Math.random() * 0.2);
  const spin = (Math.random() - 0.5) * 1440;

  piece.animate(
    [
      {
        transform: 'translate(0, 0) rotate(0deg)',
        opacity: 1,
        easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)',
      },
      {
        transform: `translate(${peakX}px, ${peakY}px) rotate(${spin * 0.6}deg)`,
        opacity: 1,
        offset: APEX_AT,
        easing: 'cubic-bezier(0.4, 0, 0.8, 0.8)',
      },
      {
        transform: `translate(${driftX}px, ${fallY}px) rotate(${spin}deg)`,
        opacity: 0,
      },
    ],
    // Uneven durations so the pieces don't all vanish on the same frame.
    {
      duration: CELEBRATION_MS * (0.8 + Math.random() * 0.2),
      fill: 'forwards',
    },
  );
}

export function celebrate(origin: Point, message: string): void {
  const notice = document.createElement('div');
  notice.className = 'celebration-notice';
  notice.setAttribute('role', 'status');
  document.body.append(notice);
  // Filled a tick later: a live region that arrives already holding its text
  // often goes unannounced.
  setTimeout(() => {
    notice.textContent = message;
  });

  if (prefersReducedMotion()) {
    // Long enough to read, since nothing else shows.
    setTimeout(() => notice.remove(), CELEBRATION_MS * 2);
    return;
  }

  const confetti = document.createElement('div');
  confetti.className = 'confetti';
  confetti.setAttribute('aria-hidden', 'true');
  for (let index = 0; index < PIECES; index += 1) {
    const piece = document.createElement('span');
    piece.className = `confetti__piece confetti__piece--${TONES[index % TONES.length]}`;
    piece.style.left = `${origin.x}px`;
    piece.style.top = `${origin.y}px`;
    confetti.append(piece);
  }
  document.body.append(confetti);
  confetti
    .querySelectorAll<HTMLElement>('.confetti__piece')
    .forEach((piece) => launch(piece, origin));

  setTimeout(() => {
    confetti.remove();
    notice.remove();
  }, CELEBRATION_MS);
}
