import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EffortPicker } from '@/presentation/logging/effort-picker';
import { EFFORT_LABELS } from '@/application/logging/view-models';

const slider = () => screen.getByRole('slider', { name: 'Effort' });

describe('EffortPicker (FR-4, ADR-0003, ADR-0034)', () => {
  it('names every level with its word, in the bubble and to assistive tech', () => {
    for (const [level, label] of Object.entries(EFFORT_LABELS)) {
      const { unmount } = render(
        <EffortPicker
          value={Number(level) as 1 | 2 | 3 | 4 | 5}
          onChange={() => {}}
        />,
      );
      const word = `${level} — ${label}`;
      expect(screen.getByRole('status')).toHaveTextContent(word);
      expect(slider()).toHaveAttribute('aria-valuetext', word);
      unmount();
    }
  });

  it('starts on "Not recorded" when no effort is set (FR-4: optional)', () => {
    render(<EffortPicker value={undefined} onChange={() => {}} />);
    expect(slider()).toHaveValue('0');
    expect(slider()).toHaveAttribute('aria-valuetext', 'Not recorded');
  });

  it('moving off the first stop selects a level', () => {
    const onChange = vi.fn();
    render(<EffortPicker value={undefined} onChange={onChange} />);
    fireEvent.change(slider(), { target: { value: '1' } });
    expect(onChange).toHaveBeenCalledWith(1);
  });

  it('moving back to the first stop clears the effort', () => {
    const onChange = vi.fn();
    render(<EffortPicker value={1} onChange={onChange} />);
    fireEvent.change(slider(), { target: { value: '0' } });
    expect(onChange).toHaveBeenCalledWith(undefined);
  });
});
