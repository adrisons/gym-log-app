import { afterEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from '@/presentation/errors/error-boundary';

afterEach(() => vi.restoreAllMocks());

it('shows a message and a way out when a screen fails to draw (spec 011 FR-004)', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => {
    throw new Error('boom');
  };
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
  expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Reload the app' }),
  ).toBeInTheDocument();
});
