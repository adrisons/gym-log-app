import { StorageError } from '@/application/errors';

/** For a change that was cut off once it had started (`willFinishLater`):
 * trying again isn't the fix. */
export function finishesLaterMessage(what: string, error: unknown): string {
  const fix =
    error instanceof StorageError && error.kind === 'quota-exceeded'
      ? 'Your device is out of space: free some up and it will finish by itself.'
      : 'It will as soon as your folder can be used again.';
  return `${what} started but couldn’t finish. ${fix}`;
}
