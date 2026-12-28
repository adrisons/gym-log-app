import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NotRestoredNotice } from '@/presentation/diary/not-restored-notice';
import { useDeletedWorkouts } from '@/application/diary/deleted-workouts-store';
import { useStorageAccess } from '@/application/storage-access';
import { hasUnconfirmedEntry } from '@/application/logging/unconfirmed-entry-tracker';
import { createSession } from '@/domain/session';
import type { SessionId } from '@/domain/ids';
import { InMemoryStorage } from '../../../support';

const session = createSession({
  id: 's1' as SessionId,
  dateTime: '2026-09-11T10:00:00.000Z',
  notes: '',
  blocks: [],
});

/** Whether a reload or a closed page would be held back. */
function leavingAsks(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('NotRestoredNotice (spec 022 FR-004)', () => {
  it('says nothing, and holds nothing back, when nothing is missing', () => {
    render(<NotRestoredNotice />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(leavingAsks()).toBe(false);
    expect(hasUnconfirmedEntry()).toBe(false);
  });

  it('stays, holding back reload and update, until the workout is written', async () => {
    const storage = new InMemoryStorage();
    vi.spyOn(storage, 'saveSession').mockRejectedValueOnce(new Error('full'));
    useStorageAccess.getState().configure(storage);
    useDeletedWorkouts.setState({ notRestored: [session] });
    render(<NotRestoredNotice />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The deleted workout wasn’t brought back.',
    );
    expect(leavingAsks()).toBe(true);
    expect(hasUnconfirmedEntry()).toBe(true);

    const retry = screen.getByRole('button', { name: 'Try again' });
    await userEvent.click(retry);
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await userEvent.click(retry);
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    );
    expect(await storage.getSession(session.id)).toEqual(session);
    expect(leavingAsks()).toBe(false);
    expect(hasUnconfirmedEntry()).toBe(false);
  });
});

describe('NotRestoredNotice, another window (spec 023)', () => {
  it('says what was left as the other window has it, until read', async () => {
    useDeletedWorkouts.setState({ superseded: 1 });
    render(<NotRestoredNotice />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'it was changed or deleted in another window',
    );
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
