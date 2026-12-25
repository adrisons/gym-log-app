/** Says that a save failed while what was entered stays on screen (spec 011
 * FR-006). `docs/design.md` §1.1: the fact, then the fix. */
import { useLoggingSession } from '@/application/logging/logging-store';
import type { SaveFailure } from '@/application/logging/logging-store';
import { Banner } from '@/presentation/design/banner';

const FACTS: Record<SaveFailure['action'], string> = {
  change: 'Your last change wasn’t saved. It’s still here.',
  workout: 'Your workout wasn’t saved. It’s still here.',
  exercise: 'That exercise wasn’t saved.',
  discard: 'The unregistered workout wasn’t discarded.',
};

/** Only "change" has no button of its own to press again. */
const FIXES: Record<SaveFailure['action'], string> = {
  change: '',
  workout: ' Tap “Log workout” to try again.',
  exercise: ' Try again.',
  discard: ' Try again.',
};

export function SaveFailureNotice() {
  const failure = useLoggingSession((s) => s.saveFailure);
  const retrySave = useLoggingSession((s) => s.retrySave);
  if (!failure) return null;

  return (
    <Banner
      label="Not saved"
      role="alert"
      pinned
      actions={
        failure.action === 'change' && (
          <button
            type="button"
            className="button button--primary"
            onClick={() => void retrySave()}
          >
            Try again
          </button>
        )
      }
    >
      <p>
        {FACTS[failure.action]}
        {failure.outOfSpace && ' Your device is out of space: free some up.'}
        {FIXES[failure.action]}
      </p>
    </Banner>
  );
}
