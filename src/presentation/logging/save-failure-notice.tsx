/** Says that a save failed while what was entered stays on screen (spec 014
 * FR-006), on the form and away from it. `docs/design.md` §1.1: the fact, then the fix. */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLoggingSession } from '@/application/logging/logging-store';
import type { SaveFailure } from '@/application/logging/logging-store';
import { Banner } from '@/presentation/design/banner';

const FACTS: Record<SaveFailure['action'], string> = {
  change: 'Your last change wasn’t saved. It’s still here.',
  workout: 'Your workout wasn’t logged. It’s still here.',
  exercise: 'The exercise wasn’t changed back.',
  discard: 'The unregistered workout wasn’t discarded.',
  conflict: 'What’s on screen isn’t saved. It’s still here.',
};

/** What another window did (spec 022), in place of the plain fact. */
const ELSEWHERE: Record<NonNullable<SaveFailure['elsewhere']>, string> = {
  changed: 'This workout was changed in another window.',
  replaced: 'Another window has an unfinished workout of its own.',
  logged: 'This workout was already logged in another window.',
  discarded: 'This workout was discarded in another window.',
};

/** On the form, only "change" has no button of its own to press again. */
const FIXES: Record<SaveFailure['action'], string> = {
  change: '',
  workout: ' Tap “Log workout” to try again.',
  exercise: ' Try again.',
  discard: ' Try again.',
  conflict: '',
};

export function FailureBanner({
  failure,
  fix = '',
  actions,
}: {
  failure: SaveFailure;
  fix?: string;
  actions?: ReactNode;
}) {
  return (
    <Banner label="Not saved" role="alert" pinned actions={actions}>
      <p>
        {failure.elsewhere && `${ELSEWHERE[failure.elsewhere]} `}
        {FACTS[failure.action]}
        {failure.outOfSpace && ' Your device is out of space: free some up.'}
        {fix}
      </p>
    </Banner>
  );
}

function RetryButton({ label }: { label: string }) {
  const retrySave = useLoggingSession((s) => s.retrySave);
  return (
    <button
      type="button"
      className="button button--primary"
      onClick={() => void retrySave()}
    >
      {label}
    </button>
  );
}

/** The two ways out of a conflict: nothing is saved until one is taken. */
function ConflictChoices({ failure }: { failure: SaveFailure }) {
  const keepFormDraft = useLoggingSession((s) => s.keepFormDraft);
  const takeStoredDraft = useLoggingSession((s) => s.takeStoredDraft);
  return (
    <>
      <button
        type="button"
        className="button button--primary"
        onClick={() => void keepFormDraft()}
      >
        {failure.elsewhere === 'logged'
          ? 'Keep as a new workout'
          : 'Keep this one'}
      </button>
      <button
        type="button"
        className="button"
        onClick={() => void takeStoredDraft()}
      >
        {failure.theirs ? 'Use the other one' : 'Clear the form'}
      </button>
    </>
  );
}

export function SaveFailureNotice() {
  const failure = useLoggingSession((s) => s.saveFailure ?? s.exerciseFailure);
  if (!failure) return null;
  return (
    <FailureBanner
      failure={failure}
      fix={FIXES[failure.action]}
      actions={
        failure.action === 'conflict' ? (
          <ConflictChoices failure={failure} />
        ) : (
          failure.action === 'change' && <RetryButton label="Try again" />
        )
      }
    />
  );
}

/** Anywhere else: only what closing the app would lose. Saving keeps the
 * workout as a draft, which the form offers to recover. */
export function UnsavedWorkoutNotice() {
  const failure = useLoggingSession((s) => s.saveFailure);
  if (!failure || failure.action === 'discard') return null;
  if (failure.action === 'conflict') {
    return (
      <FailureBanner
        failure={failure}
        actions={
          <Link to="/log" className="button button--primary">
            Review
          </Link>
        }
      />
    );
  }
  return (
    <FailureBanner
      failure={failure}
      actions={
        <RetryButton
          label={failure.action === 'workout' ? 'Save for later' : 'Try again'}
        />
      }
    />
  );
}
