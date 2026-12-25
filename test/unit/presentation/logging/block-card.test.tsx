import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BlockCard } from '@/presentation/logging/block-card';

const baseProps = {
  canMoveUp: false,
  canMoveDown: false,
  onMoveUp: () => {},
  onMoveDown: () => {},
};

describe('BlockCard (FR-006, FR-007)', () => {
  it('an unnamed block renders its position label, never "Untitled"', () => {
    render(
      <BlockCard
        {...baseProps}
        displayName="Block 2"
        hasName={false}
        onRename={() => {}}
        onDelete={() => {}}
      >
        <p>content</p>
      </BlockCard>,
    );
    expect(screen.getByText('Block 2')).toBeInTheDocument();
    expect(screen.queryByText(/untitled/i)).not.toBeInTheDocument();
  });

  const renderCard = (
    displayName: string,
    hasName: boolean,
    onRename: (name: string | undefined) => void,
  ) =>
    render(
      <BlockCard
        {...baseProps}
        displayName={displayName}
        hasName={hasName}
        onRename={onRename}
        onDelete={() => {}}
      >
        <p>content</p>
      </BlockCard>,
    );

  it('tapping the title edits it in place and Enter saves the name (ADR-0031)', async () => {
    const onRename = vi.fn();
    renderCard('Block 1', false, onRename);

    await userEvent.click(screen.getByRole('button', { name: 'Block 1' }));
    const input = screen.getByRole('textbox', { name: 'Block name' });
    expect(input).toHaveValue('');
    await userEvent.type(input, '  Squats {Enter}');

    expect(onRename).toHaveBeenCalledExactlyOnceWith('Squats');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Block 1' })).toHaveFocus();
  });

  it('leaving the field saves, and a blank name clears it', async () => {
    const onRename = vi.fn();
    renderCard('Legs', true, onRename);

    await userEvent.click(screen.getByRole('button', { name: 'Legs' }));
    await userEvent.clear(screen.getByRole('textbox'));
    await userEvent.tab();

    expect(onRename).toHaveBeenCalledExactlyOnceWith(undefined);
  });

  it('Escape discards the edit, and reopening starts from the committed name', async () => {
    const onRename = vi.fn();
    renderCard('Legs', true, onRename);

    await userEvent.click(screen.getByRole('button', { name: 'Legs' }));
    await userEvent.type(screen.getByRole('textbox'), 'x{Escape}');

    expect(onRename).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Legs' }));
    expect(screen.getByRole('textbox')).toHaveValue('Legs');
  });

  it('ignores the Enter and Escape that belong to an IME composition', async () => {
    const onRename = vi.fn();
    renderCard('Block 1', false, onRename);

    await userEvent.click(screen.getByRole('button', { name: 'Block 1' }));
    const input = screen.getByRole('textbox', { name: 'Block name' });
    fireEvent.change(input, { target: { value: 'すくわっと' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(input, { key: 'Escape', isComposing: true });

    expect(onRename).not.toHaveBeenCalled();
    expect(input).toBeInTheDocument();
  });

  it('has no Rename button, and Delete block only inside the "⋮" menu (ADR-0031)', async () => {
    renderCard('Block 1', false, () => {});

    expect(screen.queryByRole('button', { name: /rename/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /delete block/i })).toBeNull();
    await userEvent.click(
      screen.getByRole('button', { name: /block 1 actions/i }),
    );
    expect(
      screen.getByRole('button', { name: /delete block/i }),
    ).toBeInTheDocument();
  });

  it('delete calls onDelete', async () => {
    const onDelete = vi.fn();
    render(
      <BlockCard
        {...baseProps}
        displayName="Block 1"
        hasName={false}
        onRename={() => {}}
        onDelete={onDelete}
      >
        <p>content</p>
      </BlockCard>,
    );

    await userEvent.click(
      screen.getByRole('button', { name: /block 1 actions/i }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: /delete block/i }),
    );

    expect(onDelete).toHaveBeenCalled();
  });

  it('shows the given subtitle under the block name', () => {
    render(
      <BlockCard
        {...baseProps}
        displayName="Legs"
        hasName={true}
        subtitle="2 exercises"
        onRename={() => {}}
        onDelete={() => {}}
      >
        <p>content</p>
      </BlockCard>,
    );

    expect(screen.getByText('2 exercises')).toBeInTheDocument();
  });

  it('collapsing hides children and expanding shows them again (FR-2)', async () => {
    render(
      <BlockCard
        {...baseProps}
        displayName="Block 1"
        hasName={false}
        onRename={() => {}}
        onDelete={() => {}}
      >
        <p>content</p>
      </BlockCard>,
    );

    const collapseWrap = screen
      .getByText('content')
      .closest('.block-card__collapse')!;
    expect(collapseWrap).not.toHaveClass('block-card__collapse--collapsed');
    expect(collapseWrap).not.toHaveAttribute('inert');

    await userEvent.click(
      screen.getByRole('button', { name: /collapse block 1/i }),
    );
    // Animated to zero height and taken out of the tab order/AT tree
    // (`inert`) — never unmounted: a `SetRow` inside can have a debounced
    // commit in flight (ADR-0007) that must survive a mere visual collapse.
    expect(screen.getByText('content')).toBeInTheDocument();
    expect(collapseWrap).toHaveClass('block-card__collapse--collapsed');
    expect(collapseWrap).toHaveAttribute('inert');
    expect(screen.getByText('Block 1')).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: /expand block 1/i }),
    );
    // Still `inert` immediately after expanding: the grid-template-rows
    // transition is still animating open, and jsdom fires no real CSS
    // transition events on its own — content must stay clipped/unreachable
    // until the wrapper's own `onTransitionEnd` says the transition
    // actually finished (Copilot review, PR #22).
    expect(collapseWrap).not.toHaveClass('block-card__collapse--collapsed');
    expect(collapseWrap).toHaveClass('block-card__collapse--transitioning');
    expect(collapseWrap).toHaveAttribute('inert');

    fireEvent.transitionEnd(collapseWrap, {
      propertyName: 'grid-template-rows',
    });

    expect(collapseWrap).not.toHaveClass('block-card__collapse--transitioning');
    expect(collapseWrap).not.toHaveAttribute('inert');
  });

  it('Move up/Move down are disabled at the respective ends and call onMoveUp/onMoveDown otherwise (ADR-0013)', async () => {
    const onMoveUp = vi.fn();
    const onMoveDown = vi.fn();
    render(
      <BlockCard
        displayName="Block 2"
        hasName={false}
        canMoveUp={true}
        canMoveDown={false}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onRename={() => {}}
        onDelete={() => {}}
      >
        <p>content</p>
      </BlockCard>,
    );

    await userEvent.click(
      screen.getByRole('button', { name: /block 2 actions/i }),
    );
    const moveUp = screen.getByRole('button', { name: 'Move up' });
    const moveDown = screen.getByRole('button', { name: 'Move down' });
    expect(moveUp).toBeEnabled();
    expect(moveDown).toBeDisabled();

    await userEvent.click(moveUp);
    expect(onMoveUp).toHaveBeenCalled();
    expect(onMoveDown).not.toHaveBeenCalled();
  });
});
