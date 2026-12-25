import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { lazyScreen } from '@/presentation/lazy-screens';

describe('lazyScreen (spec 011 FR-001)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the screen once it is downloaded', async () => {
    const Screen = lazyScreen(async () => ({
      default: () => <h1>Insights</h1>,
    }));
    render(<Screen />);
    expect(screen.getByRole('main')).toHaveAttribute('aria-busy', 'true');
    expect(
      await screen.findByRole('heading', { name: 'Insights' }),
    ).toBeInTheDocument();
  });

  it('says so when the screen cannot be downloaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Screen = lazyScreen(() => Promise.reject(new Error('offline')));
    render(<Screen />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /couldn.t be loaded.*Your data is safe/,
    );
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });
});
