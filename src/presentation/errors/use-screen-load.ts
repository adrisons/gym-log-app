/**
 * Runs a screen's load when it opens and says whether it failed, so no
 * screen stays blank (spec 014 FR-001). Loads again once the folder is
 * opened, since it may hold other data — but not under edits the user
 * hasn't saved (`keepsEdits`), unless there is nothing on screen yet.
 *
 * `load` reads and returns a function that shows the result, which only runs
 * if no newer load has started: an older one may finish last. A load that
 * puts its result in a store returns nothing.
 *
 * `load` must be stable (`useCallback`): a new one loads again.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStorageStatusStore } from '@/application/storage-status-store';

type Load = () => Promise<(() => void) | void>;

interface ScreenLoadOptions {
  /** Don't load again while the screen works. */
  keepsEdits?: boolean;
  /** Used from the second time on, if it isn't the same. */
  reload?: Load;
}

export function useScreenLoad(
  load: Load,
  { keepsEdits = false, reload = load }: ScreenLoadOptions = {},
): { failed: boolean; retry: () => void } {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // Edits may start while a load is running, too.
  const editing = useRef(keepsEdits);
  useEffect(() => {
    editing.current = keepsEdits;
  }, [keepsEdits]);

  useEffect(() => {
    let current = true;
    const run = async () => {
      try {
        const show = await (attempt === 0 ? load() : reload());
        if (!current) return;
        if (!editing.current) show?.();
        setFailed(false);
      } catch (error) {
        console.error('Failed to load the screen', error);
        if (current) setFailed(true);
      }
    };
    void run();
    return () => {
      current = false;
    };
  }, [load, reload, attempt]);

  const followsFolder = failed || !keepsEdits;
  useEffect(() => {
    if (!followsFolder) return;
    return useStorageStatusStore.subscribe((state, previous) => {
      if (state.timesReconnected !== previous.timesReconnected) retry();
    });
  }, [followsFolder, retry]);

  return { failed, retry };
}
