import { useEffect } from 'react';
import { useStorageStatusStore } from '@/application/storage-status-store';

/** Runs `onOpened` each time a folder is opened: what the user is about to
 * confirm was worked out without its data (spec 014 FR-008). `onOpened` must
 * leave a change already running alone. */
export function useFolderOpened(onOpened: () => void): void {
  useEffect(
    () =>
      useStorageStatusStore.subscribe((state, previous) => {
        if (state.timesReconnected !== previous.timesReconnected) onOpened();
      }),
    [onOpened],
  );
}
