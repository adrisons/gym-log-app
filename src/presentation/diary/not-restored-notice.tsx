/** Says that an undo couldn't bring workouts back, until it can (spec 022
 * FR-004). Those workouts are only in memory meanwhile, so a reload or a closed
 * page asks first, and no update is offered. `docs/design.md` §1.1: the fact,
 * then the fix. */
import { useEffect } from 'react';
import { useDeletedWorkouts } from '@/application/diary/deleted-workouts-store';
import { useUnconfirmedEntryTracker } from '@/application/logging/unconfirmed-entry-tracker';
import { requireStorage } from '@/application/storage-access';
import { Banner } from '@/presentation/design/banner';

export function NotRestoredNotice() {
  const count = useDeletedWorkouts((s) => s.notRestored.length);
  const retry = useDeletedWorkouts((s) => s.retryRestore);
  const atRisk = count > 0;
  useEffect(() => {
    if (!atRisk) return;
    const { increment, decrement } = useUnconfirmedEntryTracker.getState();
    increment();
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      decrement();
    };
  }, [atRisk]);
  if (!atRisk) return <SupersededNotice />;
  return (
    <Banner
      label="Not restored"
      role="alert"
      pinned
      actions={
        <button
          type="button"
          className="button button--primary"
          onClick={() => void retry(requireStorage())}
        >
          Try again
        </button>
      }
    >
      <p>
        {count === 1
          ? 'The deleted workout wasn’t brought back.'
          : `${count} deleted workouts weren’t brought back.`}{' '}
        Try again before closing the app.
      </p>
    </Banner>
  );
}

/** Nothing is at risk here: what the other window stored stays (spec 023). */
function SupersededNotice() {
  const count = useDeletedWorkouts((s) => s.superseded);
  const dismiss = useDeletedWorkouts((s) => s.dismissSuperseded);
  if (count === 0) return null;
  return (
    <Banner
      label="Not restored"
      role="alert"
      pinned
      actions={
        <button type="button" className="button" onClick={dismiss}>
          OK
        </button>
      }
    >
      <p>
        {count === 1
          ? 'A deleted workout wasn’t brought back: it was changed or deleted in another window.'
          : `${count} deleted workouts weren’t brought back: they were changed or deleted in another window.`}
      </p>
    </Banner>
  );
}
