/**
 * The logging session's view-facing state — the draft, the exercise
 * catalogue/session cache used for search ranking, the 5-second delete
 * undo stack (FR-004/FR-023, added by US2), the whole-session change
 * history (ADR-0026), and the confirm-debounce guard (FR-025). Zustand (research.md §5), living at the application layer per
 * `docs/architecture.md`'s "session state, view models" — `presentation/`
 * only ever renders from and dispatches to this store, never holds this
 * logic itself.
 *
 * The `StoragePort` itself is held in this store's own state, set once by
 * the composition root via `configure(storage)` before the screen first
 * renders — never threaded through component props. `presentation/` must
 * never see a persistence type at all (`docs/architecture.md`'s table:
 * `presentation` may import only `application`/`presentation-design`, not
 * `application-ports`); every action below reads `get().storage` itself
 * instead of taking it as a parameter, so no component ever needs to name
 * `StoragePort` to call one.
 *
 * The actions live in `store/`, one slice per responsibility; they share one
 * `persistence` (the write queues and what they report) per store.
 *
 * Every mutating action applies its draft change to `draft` optimistically
 * *before* calling `storage.saveDraft` (constitution Principle II) — the
 * persistence call is fire-and-forget-then-confirm, never awaited before
 * the UI reflects the change.
 */

import { create } from 'zustand';
import { draftHasContent } from '@/application/logging/draft';
import type { UndoEntry } from '@/application/logging/draft';
import { createPersistence } from './store/persistence';
import { createFormSlice } from './store/form-slice';
import { createDraftSlice } from './store/draft-slice';
import { createUndoSlice } from './store/undo-slice';
import { createCatalogueSlice } from './store/catalogue-slice';
import type { LoggingSessionState } from './store/state';

export { draftHasContent };
export type { UndoEntry };
export type { LoggingSessionState, SaveFailure } from './store/state';

export const useLoggingSession = create<LoggingSessionState>((set, get) => {
  const persistence = createPersistence(set, get);
  return {
    storage: undefined,
    draft: undefined,
    pendingDraft: undefined,
    undoStack: [],
    history: [],
    catalogue: [],
    sessions: [],
    lastConfirmedAt: {},
    saveFailure: undefined,
    pendingDraftChanged: false,
    exerciseFailure: undefined,
    justRegisteredWorkout: false,
    savesRunning: 0,
    lastAddedSetId: undefined,
    ...createFormSlice(set, get, persistence),
    ...createDraftSlice(set, get, persistence),
    ...createUndoSlice(set, get, persistence),
    ...createCatalogueSlice(set, get, persistence),
  };
});
