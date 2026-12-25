/**
 * Runs a screen's load when it opens and says whether it failed, so no
 * screen stays blank (spec 012 FR-001). Loads again once the folder is
 * opened, since it may hold other data — but not under edits the user
 * hasn't saved (`keepsEdits`), unless there is nothing on screen yet.
 *
 * `load` reads and returns a function that shows the result, which only runs
 * if no newer load has started: an older one may finish last. A load that
 * puts its result in a store returns nothing.
 *
 * `load` must be stable (`useCallback`): a new one loads again.
 */
import { useCallback, useEffect, useState } from 'react';
import { useStorageStatusStore } from '@/application/storage-status-store';

export function useScreenLoad(
  load: () => Promise<(() => void) | void>,
  { keepsEdits = false }: { keepsEdits?: boolean } = {},
): { failed: boolean; retry: () => void } {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let current = true;
    load().then(
      (show) => {
        if (!current) return;
        show?.();
        setFailed(false);
      },
      (error: unknown) => {
        console.error('Failed to load the screen', error);
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [load, attempt]);

  const followsFolder = failed || !keepsEdits;
  useEffect(() => {
    if (!followsFolder) return;
    return useStorageStatusStore.subscribe((state, previous) => {
      if (state.timesReconnected !== previous.timesReconnected) retry();
    });
  }, [followsFolder, retry]);

  return { failed, retry };
}
