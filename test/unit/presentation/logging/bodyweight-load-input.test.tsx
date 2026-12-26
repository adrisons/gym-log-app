import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BodyweightLoadInput } from '@/presentation/logging/bodyweight-load-input';

describe('BodyweightLoadInput (FR-014)', () => {
  it('shows "Bodyweight only" when no component is set', () => {
    render(
      <BodyweightLoadInput addedOrAssistedKg={undefined} onChange={() => {}} />,
    );
    expect(screen.getByText('Bodyweight only')).toBeInTheDocument();
  });

  it('reports an added component', () => {
    render(<BodyweightLoadInput addedOrAssistedKg={10} onChange={() => {}} />);
    expect(screen.getByText('Bodyweight +10 kg')).toBeInTheDocument();
  });

  it('reports an assisted (negative) component', () => {
    render(<BodyweightLoadInput addedOrAssistedKg={-20} onChange={() => {}} />);
    expect(screen.getByText('Bodyweight -20 kg')).toBeInTheDocument();
  });

  it('clamps an added value above 300 to +300', () => {
    const onChange = vi.fn();
    render(
      <BodyweightLoadInput addedOrAssistedKg={undefined} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '+ Added' }));
    fireEvent.change(screen.getByRole('spinbutton'), {
      target: { value: '500' },
    });
    expect(onChange).toHaveBeenLastCalledWith(300);
  });

  it('records an assisted figure, typed positive, as negative and clamped', () => {
    const onChange = vi.fn();
    render(
      <BodyweightLoadInput addedOrAssistedKg={undefined} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '− Assisted' }));
    fireEvent.change(screen.getByRole('spinbutton'), {
      target: { value: '500' },
    });
    expect(onChange).toHaveBeenLastCalledWith(-300);
  });

  it('shows an assisted set as a positive figure under "Assisted"', () => {
    render(<BodyweightLoadInput addedOrAssistedKg={-20} onChange={() => {}} />);
    expect(screen.getByRole('spinbutton')).toHaveValue(20);
    expect(screen.getByRole('button', { name: '− Assisted' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('drops the component when "Bodyweight" is chosen', () => {
    const onChange = vi.fn();
    render(<BodyweightLoadInput addedOrAssistedKg={10} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Bodyweight' }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it('treats exactly 0 as "no component"', () => {
    const onChange = vi.fn();
    render(<BodyweightLoadInput addedOrAssistedKg={10} onChange={onChange} />);
    fireEvent.change(screen.getByRole('spinbutton'), {
      target: { value: '0' },
    });
    expect(onChange).toHaveBeenCalledWith(undefined);
  });

  it('clears the component when decreased past zero', () => {
    const onChange = vi.fn();
    render(<BodyweightLoadInput addedOrAssistedKg={1} onChange={onChange} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Decrease weight by 2.5' }),
    );
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });
});
