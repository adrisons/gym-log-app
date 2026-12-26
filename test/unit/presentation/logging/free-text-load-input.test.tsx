import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FreeTextLoadInput } from '@/presentation/logging/free-text-load-input';

describe('FreeTextLoadInput (FR-012)', () => {
  it('shows a visible character counter', () => {
    render(
      <FreeTextLoadInput text="abc" suggestions={[]} onChange={() => {}} />,
    );
    expect(screen.getByText('3/40')).toBeInTheDocument();
  });

  it('hard-stops entry at 40 characters', () => {
    render(<FreeTextLoadInput text="" suggestions={[]} onChange={() => {}} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input.maxLength).toBe(40);
  });

  it('offers previously used values as chips that fill the field', async () => {
    const onChange = vi.fn();
    render(
      <FreeTextLoadInput
        text=""
        suggestions={['Setting 4', 'Setting 6']}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Setting 6' }));
    expect(onChange).toHaveBeenCalledWith('Setting 6');
  });

  it('narrows the chips to what is typed', () => {
    render(
      <FreeTextLoadInput
        text="6"
        suggestions={['Setting 4', 'Setting 6']}
        onChange={() => {}}
      />,
    );
    expect(
      screen.queryByRole('button', { name: 'Setting 4' }),
    ).not.toBeInTheDocument();
  });

  it('calls onChange as the user types', async () => {
    const onChange = vi.fn();
    render(<FreeTextLoadInput text="" suggestions={[]} onChange={onChange} />);
    await userEvent.type(screen.getByRole('textbox'), 'x');
    expect(onChange).toHaveBeenCalledWith('x');
  });

  it('truncates a chip longer than the field allows', async () => {
    const onChange = vi.fn();
    render(
      <FreeTextLoadInput
        text=""
        suggestions={['x'.repeat(60)]}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole('button'));
    expect(onChange).toHaveBeenCalledWith('x'.repeat(40));
  });
});
