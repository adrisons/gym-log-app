/**
 * FR-006, FR-007: one block. Unnamed blocks show their position label
 * ("Block N"), never "Untitled" (computed in `toBlockViewModel`, not
 * here). Tapping the title renames the block in place (ADR-0031); delete
 * triggers the parent's undo-producing action.
 *
 * Move up, Move down and Delete block live in the shared `OverflowMenu` at
 * every width (ADR-0031).
 *
 * `footer`, when given, renders after the exercise entries — the block's
 * own "add exercise" control, so grouping exercises into this block is a
 * single tap from where its contents already are.
 *
 * Collapse/expand (`docs/requirements.md` FR-2) is local UI state, reset
 * on remount — never persisted as part of the Session, and independent of
 * the block's own 5-second delete-undo window. The body always stays
 * mounted, collapsed or not — never conditionally rendered — because a
 * `SetRow` inside can have a commit debounced-but-not-yet-fired
 * (ADR-0007), and that timer is deliberately not cancelled on unmount;
 * unmounting the body here would discard that in-flight `SetRow`
 * instance's own local state the moment a block collapses, which is a
 * mere visual fold, not the "navigated away" case ADR-0007's guarantee is
 * about. Collapsing animates the body's height to zero (`docs/design.md`
 * §4.1 — this answers "where did that content go") via a CSS grid-rows
 * transition rather than snapping with the `hidden` attribute, which
 * can't be animated (its `display: none` applies instantly). `inert`
 * takes over `hidden`'s job of pulling collapsed content out of the tab
 * order and off assistive tech while it's visually clipped — the grid
 * trick alone only hides it visually, `inert` alone doesn't animate, the
 * two together are what a collapsed-but-still-technically-present region
 * actually needs.
 *
 * Move up/down (ADR-0013) reorders this block among its session's other
 * blocks — mirrors `ExerciseEntryCard`'s own move-within-list controls one
 * level up.
 */
import { useEffect, useState } from 'react';
import { useStuck } from '@/presentation/design/use-stuck';
import type { ReactNode, TransitionEvent } from 'react';
import { Icon } from '@/presentation/design/icons';
import { EditableTitle } from '@/presentation/design/editable-title';
import { prefersReducedMotion } from '@/presentation/design/motion';
import { OverflowMenu } from './overflow-menu';
import './logging.css';

export interface BlockCardProps {
  displayName: string;
  hasName: boolean;
  subtitle?: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRename: (name: string | undefined) => void;
  onDelete: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function BlockCard({
  displayName,
  hasName,
  subtitle,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onRename,
  onDelete,
  children,
  footer,
}: BlockCardProps) {
  const [collapsed, setCollapsed] = useState(false);
  // Keeps `.block-card__body` clipped (and the region `inert`, below) for
  // the duration of the collapse's own grid-template-rows transition,
  // expanding included — toggling `collapsed` alone drops overflow:hidden
  // (and `inert`) the instant `--collapsed` is removed, while the row is
  // still animating open, so an exercise/set's full-height content can
  // briefly paint outside the still-growing track and overlap the header,
  // and focus/assistive tech can enter a region that isn't actually
  // visible yet. Cleared by the wrapper's own
  // `onTransitionEnd` rather than a timeout duplicating the CSS
  // transition's duration as a JS literal — nothing to keep in sync if
  // that duration ever changes. Never set true under
  // `prefers-reduced-motion` in the first place, since no transition
  // fires there to end and clear it — leaving it permanently true would
  // reintroduce the very overflow-menu clipping bug this mechanism
  // replaced.
  const [isTransitioning, setIsTransitioning] = useState(false);

  // If the OS preference flips to reduced-motion mid-transition, the CSS
  // transition `handleCollapseTransitionEnd` normally waits on stops
  // firing at all — leaving `isTransitioning` (and the `inert` it drives)
  // stuck true forever, permanently hiding this block's content from
  // focus/assistive tech.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setIsTransitioning(false);
      }
    };
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  function toggleCollapsed() {
    setCollapsed((current) => !current);
    if (!prefersReducedMotion()) {
      setIsTransitioning(true);
    }
  }

  function handleCollapseTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
    // `.block-card__collapse` transitions both `grid-template-rows` and
    // `margin-top` in parallel (see logging.css) — react to just one so
    // this doesn't fire twice per toggle.
    if (event.propertyName === 'grid-template-rows') {
      setIsTransitioning(false);
    }
  }

  const { ref: headerRef, stuck } = useStuck<HTMLDivElement>();

  return (
    <section
      className="block-card block-card--collapsible"
      aria-label={displayName}
    >
      <div
        ref={headerRef}
        className={`block-card__header${stuck ? ' block-card__header--stuck' : ''}`}
      >
        <button
          type="button"
          className="button block-card__collapse-toggle hit-area"
          aria-expanded={!collapsed}
          aria-label={
            collapsed ? `Expand ${displayName}` : `Collapse ${displayName}`
          }
          onClick={toggleCollapsed}
        >
          <Icon name={collapsed ? 'chevron-right' : 'chevron-down'} />
        </button>
        <div className="block-card__title">
          <h2 className="marked">
            <EditableTitle
              text={displayName}
              value={hasName ? displayName : ''}
              label="Block name"
              onRename={onRename}
            />
          </h2>
          {subtitle && (
            <span className="block-card__subtitle detail">{subtitle}</span>
          )}
        </div>
        <OverflowMenu label={`${displayName} actions`} title={displayName}>
          <button
            type="button"
            className="button button--icon-label"
            disabled={!canMoveUp}
            aria-disabled={!canMoveUp}
            onClick={onMoveUp}
          >
            <Icon name="chevron-up" />
            Move up
          </button>
          <button
            type="button"
            className="button button--icon-label"
            disabled={!canMoveDown}
            aria-disabled={!canMoveDown}
            onClick={onMoveDown}
          >
            <Icon name="chevron-down" />
            Move down
          </button>
          <button
            type="button"
            className="button button--icon-label"
            onClick={onDelete}
          >
            <Icon name="trash" />
            Delete block
          </button>
        </OverflowMenu>
      </div>
      <div
        className={`block-card__collapse${collapsed ? ' block-card__collapse--collapsed' : ''}${isTransitioning ? ' block-card__collapse--transitioning' : ''}`}
        inert={collapsed || isTransitioning}
        onTransitionEnd={handleCollapseTransitionEnd}
      >
        <div className="block-card__body">
          <div className="block-card__content">
            {children}
            {footer}
          </div>
        </div>
      </div>
    </section>
  );
}
