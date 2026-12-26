import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Modal } from '../../../../src/presentation/design/modal';
import { AddExerciseControl } from '../../../../src/presentation/logging/add-exercise-control';
import { OverflowMenu } from '../../../../src/presentation/logging/overflow-menu';

// ADR-0023: on phones, menus and dialogs open as a bottom drawer.

function emulatePhone(isPhone: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: isPhone && query.includes('max-width'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function renderMenu(onEdit = vi.fn()) {
  render(
    <OverflowMenu label="Back squat actions" title="Back squat">
      <button type="button" onClick={onEdit}>
        Edit exercise…
      </button>
    </OverflowMenu>,
  );
  return onEdit;
}

const trigger = () =>
  screen.getByRole('button', { name: 'Back squat actions' });

afterEach(() => vi.unstubAllGlobals());

describe('OverflowMenu on a phone', () => {
  it('opens its actions in a titled drawer', async () => {
    emulatePhone(true);
    renderMenu();

    await userEvent.click(trigger());

    const drawer = screen.getByRole('dialog', { name: 'Back squat actions' });
    expect(drawer).toHaveClass('dialog--drawer');
    expect(
      screen.getByRole('heading', { name: 'Back squat' }),
    ).toBeInTheDocument();
  });

  it('runs the chosen action, closes, and returns focus to the trigger', async () => {
    emulatePhone(true);
    const onEdit = renderMenu();

    await userEvent.click(trigger());
    await userEvent.click(
      screen.getByRole('button', { name: 'Edit exercise…' }),
    );

    expect(onEdit).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('keeps Shift+Tab inside the drawer from where focus starts', async () => {
    emulatePhone(true);
    renderMenu();

    await userEvent.click(trigger());
    expect(screen.getByRole('dialog')).toHaveFocus();
    await userEvent.tab({ shift: true });

    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('closes on Escape and on a backdrop tap', async () => {
    emulatePhone(true);
    renderMenu();

    await userEvent.click(trigger());
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('dialog').parentElement!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('OverflowMenu on a wide screen', () => {
  it('stays a popover, with no drawer', async () => {
    emulatePhone(false);
    renderMenu();

    await userEvent.click(trigger());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Edit exercise…' }),
    ).toBeInTheDocument();
  });
});

describe('Modal', () => {
  it('keeps focus when new content removes the focused control', async () => {
    const onClose = vi.fn();
    function Steps() {
      const [confirming, setConfirming] = useState(false);
      return (
        <Modal title="Edit exercise" onClose={onClose}>
          {confirming ? (
            <p>Sure?</p>
          ) : (
            <button type="button" onClick={() => setConfirming(true)}>
              Delete exercise…
            </button>
          )}
        </Modal>
      );
    }
    render(<Steps />);

    await userEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('dialog')).toHaveFocus();
    await userEvent.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('returns focus to a tapped button that never received it', () => {
    render(
      <AddExerciseControl
        buttonLabel="Add exercise"
        fieldLabel="Exercise"
        search={() => []}
        onSelectExercise={() => {}}
        onCreateExercise={() => Promise.resolve()}
      />,
    );
    const button = screen.getByRole('button', { name: 'Add exercise' });

    // `fireEvent`, unlike `userEvent`, leaves focus alone — as Safari does.
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(button).toHaveFocus();
  });

  it('tells the drawer what the keyboard covers, and stops when closed', () => {
    emulatePhone(true);
    const viewport = Object.assign(new EventTarget(), {
      offsetTop: 40,
      height: 500,
    });
    const remove = vi.spyOn(viewport, 'removeEventListener');
    vi.stubGlobal('visualViewport', viewport);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(
      800,
    );
    const { unmount } = render(
      <Modal title="New exercise" onClose={() => {}}>
        <input />
      </Modal>,
    );
    const backdrop = screen.getByRole('dialog').parentElement!;
    const read = (name: string) => backdrop.style.getPropertyValue(name);
    expect(read('--viewport-top')).toBe('40px');
    expect(read('--keyboard-inset')).toBe('260px');
    // The backdrop keeps covering the whole screen.
    expect(backdrop.style.height).toBe('');

    viewport.height = 800;
    viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event('resize'));
    expect(read('--keyboard-inset')).toBe('0px');

    unmount();
    expect(remove.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(['resize', 'scroll']),
    );
  });
});

describe('touch gestures on a drawer', () => {
  it('cancels a swipe with nothing to scroll, but not a pinch', () => {
    emulatePhone(true);
    render(
      <Modal title="Drawer" onClose={() => {}}>
        <p>Short</p>
      </Modal>,
    );
    const drawer = screen.getByRole('dialog');

    // fireEvent returns false when the default action was cancelled.
    expect(fireEvent.touchMove(drawer, { touches: [{}] })).toBe(false);
    expect(fireEvent.touchMove(drawer, { touches: [{}, {}] })).toBe(true);
  });
});
