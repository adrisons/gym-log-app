/**
 * One change to the data folder at a time, across every open tab (ADR-0035).
 * Reads may overlap each other but never a change. Web Locks exist wherever
 * the File System Access API does, so there is no fallback.
 *
 * Not reentrant: code already holding the lock must not ask for it again.
 */
const LOCK_NAME = 'gym-log-data-folder';

export async function withFolderLock<T>(
  mode: 'shared' | 'exclusive',
  operation: () => Promise<T>,
): Promise<T> {
  return navigator.locks.request(LOCK_NAME, { mode }, operation);
}
