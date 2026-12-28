import { afterEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { useSettingsStore } from '@/application/settings-store';
import { useLoggingSession } from '@/application/logging/logging-store';
import { ErrorBoundary } from '@/presentation/errors/error-boundary';
import { RethrowRouteError } from '@/presentation/errors/rethrow-route-error';

afterEach(() => vi.restoreAllMocks());

it('shows a message and a way out when a screen fails to draw (spec 014 FR-004)', () => {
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

it('gets the failure of a screen that the router caught first (ADR-0048)', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => {
    throw new Error('boom');
  };
  const router = createMemoryRouter([
    {
      errorElement: <RethrowRouteError />,
      children: [{ path: '/', element: <Broken /> }],
    },
  ]);
  render(
    <ErrorBoundary>
      <RouterProvider router={router} />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
  expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
});

it('offers to save what is only in memory before reloading (spec 014 FR-002)', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const retrySave = vi.fn(() => Promise.resolve());
  useLoggingSession.setState({
    saveFailure: { action: 'change', outOfSpace: false },
    retrySave,
  });
  const Broken = () => {
    throw new Error('boom');
  };
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retrySave).toHaveBeenCalled();
});

it('waits for a save still running before reloading (spec 014 FR-002)', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => {
    throw new Error('boom');
  };
  useLoggingSession.setState({ saveFailure: undefined, savesRunning: 1 });
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  act(() => useLoggingSession.setState({ savesRunning: 0 }));
  expect(screen.getByRole('button', { name: 'Reload the app' })).toBeEnabled();
});

it('offers to save a preference that failed before reloading (spec 014 FR-002)', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const updateSettings = vi.fn(() => Promise.resolve());
  useSettingsStore.setState({
    unsaved: true,
    saveFailed: true,
    updateSettings,
  });
  const Broken = () => {
    throw new Error('boom');
  };
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByText(/preference wasn’t saved/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(updateSettings).toHaveBeenCalled();
});
