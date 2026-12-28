/** Says that a save failed while what was entered stays on screen (spec 014
 * FR-006), on the form and away from it. `docs/design.md` §1.1: the fact, then the fix. */
import { useLoggingSession } from '@/application/logging/logging-store';
import type { SaveFailure } from '@/application/logging/logging-store';
import { Banner } from '@/presentation/design/banner';

const FACTS: Record<SaveFailure['action'], string> = {
  change: 'Your last change wasn’t saved. It’s still here.',
  workout: 'Your workout wasn’t logged. It’s still here.',
  exercise: 'The exercise wasn’t changed back.',
  discard: 'The unregistered workout wasn’t discarded.',
};

/** On the form, only "change" has no button of its own to press again. */
const FIXES: Record<SaveFailure['action'], string> = {
  change: '',
  workout: ' Tap “Log workout” to try again.',
  exercise: ' Try again.',
  discard: ' Try again.',
};

export function FailureBanner({
  failure,
  fix = '',
  retryLabel,
}: {
  failure: SaveFailure;
  fix?: string;
  retryLabel?: string | undefined;
}) {
  const retrySave = useLoggingSession((s) => s.retrySave);
  return (
    <Banner
      label="Not saved"
      role="alert"
      pinned
      actions={
        retryLabel && (
          <button
            type="button"
            className="button button--primary"
            onClick={() => void retrySave()}
          >
            {retryLabel}
          </button>
        )
      }
    >
      <p>
        {FACTS[failure.action]}
        {failure.outOfSpace && ' Your device is out of space: free some up.'}
        {fix}
      </p>
    </Banner>
  );
}

export function SaveFailureNotice() {
  const failure = useLoggingSession((s) => s.saveFailure ?? s.exerciseFailure);
  if (!failure) return null;
  return (
    <FailureBanner
      failure={failure}
      fix={FIXES[failure.action]}
      retryLabel={failure.action === 'change' ? 'Try again' : undefined}
    />
  );
}

/** Anywhere else: only what closing the app would lose. Saving keeps the
 * workout as a draft, which the form offers to recover. */
export function UnsavedWorkoutNotice() {
  const failure = useLoggingSession((s) => s.saveFailure);
  if (!failure || failure.action === 'discard') return null;
  return (
    <FailureBanner
      failure={failure}
      retryLabel={failure.action === 'workout' ? 'Save for later' : 'Try again'}
    />
  );
}
