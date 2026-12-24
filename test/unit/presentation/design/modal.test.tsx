import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
