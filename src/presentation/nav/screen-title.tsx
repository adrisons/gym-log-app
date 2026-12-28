/**
 * Lets each `AppShell`-routed screen hand its own title up to `HeaderNav`,
 * which renders it to the left of the menu button instead of each screen
 * spending its own vertical space on a heading row (design-refinement
 * request). Presentation-only UI chrome state — deliberately a plain React
 * context here, not a store under `application/` (`docs/architecture.md`'s
 * layer rules: nothing about "what heading text is on screen right now" is
 * domain or application state).
 *
 * `LoggingShell` (the `/log` route) has no `HeaderNav` at all (ADR-0043) and
 * is never wrapped in this provider — `LoggingScreen` keeps its own `<h1>`.
 *
 * ADR-0014: a screen may also register a `backTo` route — `HeaderNav`
 * renders it as a back arrow to the left of the title, replacing that
 * screen's own close/back control (`SessionDetailScreen`'s old floating
 * "×" button, misplaced on narrow phones per the request this ADR
 * responds to). Every screen sets it on every mount (`undefined` by
 * default), so navigating to a screen with no `backTo` of its own always
 * clears whatever the previous screen left behind.
 *
 * A screen may also register a `backGuard` alongside `backTo` — called
 * right before `HeaderNav` follows that link, it returns `false` to cancel
 * the navigation. `SessionDetailScreen` uses this so tapping the navbar's
 * back arrow with unsaved edits pending doesn't silently discard them the
 * same way its own explicit "Discard changes" button does
 * — the back arrow is reachable from anywhere on the screen and
 * easy to tap by reflex, unlike a button the user chose to scroll to.
 *
 * ADR-0019: a screen may also take over the header's right-hand side from
 * the app menu (`useScreenHeaderActions`) — `SessionDetailScreen` swaps the
 * hamburger for its own "⋮" workout menu. The screen portals its own
 * element into a slot `HeaderNav` renders (a portal, not a ReactNode
 * registered in context: a fresh element identity every render would
 * re-trigger the registering effect forever, the same trap `backGuard`
 * above documents).
 *
 * ADR-0031: a screen may make its title editable in place
 * (`useEditableScreenTitle`).
 */
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { usePageTitle } from './page-title';

type BackGuard = () => boolean;

export interface TitleRename {
  /** The stored name, `''` when the title is a fallback. */
  value: string;
  /** Names the field. */
  label: string;
  onRename: (name: string | undefined) => void;
}

interface ScreenTitleContextValue {
  title: string;
  setTitle: (title: string) => void;
  backTo: string | undefined;
  setBackTo: (backTo: string | undefined) => void;
  backGuard: BackGuard | undefined;
  // `Dispatch<SetStateAction<...>>`, not a plain `(v) => void`, since
  // `BackGuard` is itself a function — storing one via `useSetScreenTitle`
  // below must go through the updater-function form
  // (`setBackGuard(() => backGuard)`) so React stores the function itself
  // rather than calling it as an updater.
  setBackGuard: Dispatch<SetStateAction<BackGuard | undefined>>;
  titleRename: TitleRename | undefined;
  setTitleRename: (rename: TitleRename | undefined) => void;
  menuHidden: boolean;
  setMenuHidden: (hidden: boolean) => void;
  actionsSlot: HTMLElement | null;
  setActionsSlot: (slot: HTMLElement | null) => void;
}

const ScreenTitleContext = createContext<ScreenTitleContextValue | undefined>(
  undefined,
);

export function ScreenTitleProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState('');
  const [backTo, setBackTo] = useState<string | undefined>(undefined);
  const [backGuard, setBackGuard] = useState<BackGuard | undefined>(undefined);
  const [titleRename, setTitleRename] = useState<TitleRename | undefined>(
    undefined,
  );
  const [menuHidden, setMenuHidden] = useState(false);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  return (
    <ScreenTitleContext.Provider
      value={{
        title,
        setTitle,
        backTo,
        setBackTo,
        backGuard,
        setBackGuard,
        titleRename,
        setTitleRename,
        menuHidden,
        setMenuHidden,
        actionsSlot,
        setActionsSlot,
      }}
    >
      {children}
    </ScreenTitleContext.Provider>
  );
}

/** `HeaderNav`'s own read side. */
export function useScreenTitle(): string {
  return useContext(ScreenTitleContext)?.title ?? '';
}

/** `HeaderNav`'s own read side for the back-arrow target, if any. */
export function useScreenBackTo(): string | undefined {
  return useContext(ScreenTitleContext)?.backTo;
}

/** `HeaderNav`'s own read side for the back-arrow's guard, if any — called
 * right before following `backTo`; returning `false` cancels the
 * navigation. */
export function useScreenBackGuard(): BackGuard | undefined {
  return useContext(ScreenTitleContext)?.backGuard;
}

/**
 * A screen calls this once, unconditionally, near the top of its component
 * (before any early return — Rules of Hooks) with whatever its heading
 * currently is, and optionally a route to back-navigate to (ADR-0014) plus
 * a guard for that back arrow. Re-registers whenever `title`/`backTo`/
 * `backGuard` change (e.g. `ProgressionScreen`'s title starts as a
 * placeholder and becomes the loaded exercise's name once data resolves).
 * A layout effect, not a plain one, so the new screen's title/back-arrow
 * are in place before the browser paints — otherwise the previous
 * screen's would flash for one frame after a route change, since React
 * unmounts/mounts across routes rather than re-rendering one persistent
 * component.
 */
export function useSetScreenTitle(
  title: string,
  backTo?: string,
  backGuard?: BackGuard,
): void {
  const ctx = useContext(ScreenTitleContext);
  // A screen with its own heading passes '' and names the page itself.
  usePageTitle(title || undefined);
  // A caller typically passes `backGuard` as an inline arrow function (it
  // needs to close over that render's own local state, e.g.
  // `SessionDetailScreen`'s `dirtyRef`) — a fresh identity every render.
  // Read synchronously during render (not the effect below) into a ref, so
  // the effect's own dependency list never needs that unstable identity —
  // including it directly caused an infinite render loop (the effect ran,
  // called `setBackGuard`, which re-rendered this component, which created
  // a new `backGuard` identity, which reran the effect).
  // `stableGuard`'s own identity (created once, via `useRef`) is
  // what actually gets registered, always delegating to whatever
  // `backGuardRef` currently holds.
  const backGuardRef = useRef<BackGuard | undefined>(undefined);
  const stableGuardRef = useRef<BackGuard>(
    () => backGuardRef.current?.() ?? true,
  );

  // Keeps `backGuardRef` current every render, but as its own effect with
  // no dependency array (rather than a plain assignment during render,
  // which the ref rules above forbid) — `HeaderNav` only ever calls
  // `stableGuardRef.current` from a click handler, well after this has
  // committed, so there's no staleness window this needs to close any
  // faster than "after every render".
  useLayoutEffect(() => {
    backGuardRef.current = backGuard;
  });

  useLayoutEffect(() => {
    ctx?.setTitle(title);
    ctx?.setBackTo(backTo);
    ctx?.setBackGuard(() => stableGuardRef.current);
  }, [ctx, title, backTo]);
}

/** `HeaderNav`'s own read side: how to rename the title, if it can be. */
export function useScreenTitleRename(): TitleRename | undefined {
  return useContext(ScreenTitleContext)?.titleRename;
}

/**
 * Makes the screen's title editable in place while the screen is mounted.
 * `value` is `undefined` while there is nothing to rename yet. `onRename` is
 * kept in a ref for the same reason as `backGuard` above.
 */
export function useEditableScreenTitle(
  value: string | undefined,
  label: string,
  onRename: (name: string | undefined) => void,
): void {
  const setTitleRename = useContext(ScreenTitleContext)?.setTitleRename;
  const onRenameRef = useRef(onRename);
  useLayoutEffect(() => {
    onRenameRef.current = onRename;
  });
  useLayoutEffect(() => {
    if (value === undefined) return;
    setTitleRename?.({
      value,
      label,
      onRename: (name) => onRenameRef.current(name),
    });
    return () => setTitleRename?.(undefined);
  }, [setTitleRename, value, label]);
}

/** `HeaderNav`'s own read side: whether the current screen replaced the app
 * menu with its own header actions (`useScreenHeaderActions`). */
export function useScreenMenuHidden(): boolean {
  return useContext(ScreenTitleContext)?.menuHidden ?? false;
}

/** `HeaderNav`'s own write side: registers the DOM node the screen's own
 * actions are portalled into (`null` once that node unmounts). */
export function useSetHeaderActionsSlot(): (slot: HTMLElement | null) => void {
  const ctx = useContext(ScreenTitleContext);
  return ctx?.setActionsSlot ?? noopSetSlot;
}

function noopSetSlot(): void {
  // No provider (e.g. `LoggingShell`) — there is no header to fill.
}

/**
 * A screen calls this to replace the app menu in `HeaderNav` with its own
 * actions (ADR-0019). While the screen is mounted the hamburger is hidden;
 * the returned element (`null` until `HeaderNav` has rendered it) is where
 * the screen should `createPortal` its own controls. The menu comes back
 * the moment the screen unmounts.
 */
export function useScreenHeaderActions(): HTMLElement | null {
  const ctx = useContext(ScreenTitleContext);
  const setMenuHidden = ctx?.setMenuHidden;
  useLayoutEffect(() => {
    setMenuHidden?.(true);
    return () => setMenuHidden?.(false);
  }, [setMenuHidden]);
  return ctx?.actionsSlot ?? null;
}
