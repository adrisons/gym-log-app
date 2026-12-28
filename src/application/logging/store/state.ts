/**
 * What `useLoggingSession` holds and does. Each slice under `store/`
 * implements a part of it.
 */

import type { StateCreator } from 'zustand';
import type {
  ExerciseReplacement,
  StoragePort,
  DraftVersion,
  LoggingDraft,
} from '@/application/ports/storage-port';
import type { Exercise } from '@/domain/exercise';
import type { Session } from '@/domain/session';
import type { ExerciseId } from '@/domain/ids';
import type {
  CreateExerciseInput,
  EditExerciseResult,
  ExerciseChanges,
} from '@/application/logging/use-cases';
import type { ExerciseCategory } from '@/application/catalogue/categories';
import type {
  AddSetInput,
  DraftBlock,
  UndoEntry,
} from '@/application/logging/draft';
import type {
  ExerciseEdit,
  HistoryStep,
} from '@/application/logging/session-history';

/** What the user was doing when a save failed (spec 014 FR-006). What they
 * entered is still on screen in every case. */
export interface SaveFailure {
  action: 'change' | 'workout' | 'exercise' | 'discard' | 'conflict';
  outOfSpace: boolean;
  /** For a `'conflict'`: what another window did to the workout on the form
   * (spec 023). `replaced` means its place holds another one. */
  elsewhere?: 'changed' | 'replaced' | 'logged' | 'discarded';
  /** The draft stored when that was found out. Keeping the form's writes over
   * this one only: a later change is asked about again. */
  theirs?: DraftVersion | null;
  /** The exercises the form named then, to keep them if asked. */
  named?: Exercise[];
}

export interface LoggingSessionState {
  storage: StoragePort | undefined;
  draft: LoggingDraft | undefined;
  /** FR-028 (ADR-0009): a draft found already stored when the form was
   * opened, offered as a recovery banner — never auto-loaded into `draft`.
   * `undefined` once resolved (recovered or discarded) or when none was
   * stored to begin with. Adding a block, exercise, or set to `draft` is
   * refused by this store while this is set (see `addBlock`/
   * `addExerciseEntry`/`addSet`), so an unresolved pending draft can never
   * be silently overwritten by unrelated new input. */
  pendingDraft: LoggingDraft | undefined;
  /** The pending draft was changed in another window after it was offered. */
  pendingDraftChanged: boolean;
  undoStack: UndoEntry[];
  /** Every change to the active draft, newest last (ADR-0026). */
  history: HistoryStep<LoggingDraft>[];
  catalogue: Exercise[];
  sessions: Session[];
  /** entryId → ms epoch of the last confirmed set on that entry (FR-025). */
  lastConfirmedAt: Record<string, number>;
  /** The last save of the workout on the form that failed, until one works
   * (spec 014 FR-006). */
  saveFailure: SaveFailure | undefined;
  /** The same for undoing an exercise edit. Apart, because one being saved
   * says nothing about the other. */
  exerciseFailure: SaveFailure | undefined;
  /** Set true only once `registerWorkout` stored the workout for good
   * (ADR-0009, ADR-0035: not while it is only in memory) — the one
   * reliable signal for "this visit registered a workout", which
   * `LoggingScreen` reads once, to celebrate the save, and clears
   * (`clearJustRegisteredWorkout`). Recording a set no longer sets this on
   * its own: a set can be safely recorded in a draft for a long time
   * before (or without ever) being registered as a Session. */
  justRegisteredWorkout: boolean;
  /** Saves of the form still running: reloading the app would lose them. */
  savesRunning: number;
  /** The id of the set `addSet` most recently appended — `undefined` once
   * consumed or before any set has been added this visit. `LoggingScreen`
   * reads this once per commit to mark only that one `.set-summary` row
   * for the entrance animation, not every row already on screen, and
   * clears it itself (`clearLastAddedSetId`) once that one animation has
   * had time to play — left set indefinitely, a later, unrelated remount
   * of the same route (or a delete-then-undo restoring a set under its
   * original id) would replay the animation for a row that isn't actually
   * new anymore. */
  lastAddedSetId: string | undefined;

  /** Called once by the composition root before the screen first renders. */
  configure: (storage: StoragePort) => void;
  initialize: () => Promise<void>;
  /** Reads everything again with the form open, once the folder is back or
   * chosen. A workout being written stays; an empty form makes way for a
   * stored draft, which the next edit would otherwise replace. */
  reload: () => Promise<void>;
  /** Runs a change that replaces the stored draft on purpose, after the saves
   * already waiting, and forgets the form, so nothing replaced is saved
   * again. Rejects if `change` does; the form stays unless the change will
   * finish later. */
  replaceStored: (change: () => Promise<void>) => Promise<void>;
  /** Runs a change that replaces exercises, after the saves already waiting,
   * and points the form at the new ones: what it holds may not be stored.
   * Rejects if `change` does. */
  replaceExercises: (
    replaced: ExerciseReplacement[],
    change: () => Promise<void>,
  ) => Promise<void>;
  setSessionDateTime: (iso: string) => Promise<void>;
  /** ADR-0031. FR-028: a no-op while `pendingDraft` is set — a change to the
   * still-empty draft would otherwise remove the stored one. */
  renameSession: (name: string | undefined) => Promise<void>;
  /** FR-028: a no-op while `pendingDraft` is set — the user must recover or
   * discard it first. */
  addExerciseEntry: (exerciseId: ExerciseId, blockId?: string) => Promise<void>;
  /** Resolves the entry's *current* block itself (entry ids are globally
   * unique — `findBlockIdForEntry`), rather than taking one from the
   * caller: a caller that scheduled this call before the entry was moved
   * to a different block (`moveExerciseAcrossBlocks`) would otherwise bake
   * in a block id the entry no longer lives under by the time a debounced
   * commit (ADR-0007) actually fires. A no-op if the entry no longer
   * resolves to any block at all (deleted in the meantime), or while
   * `pendingDraft` is set (FR-028). */
  addSet: (entryId: string, input: AddSetInput) => Promise<void>;
  /** ADR-0010: edits an already-recorded set in place, resolving the
   * entry's *current* block the same way `addSet` does (`findBlockIdForEntry`).
   * A no-op if the entry no longer resolves to any block, or while
   * `pendingDraft` is set (FR-028). No debounce — this is always an
   * explicit, single confirm-button tap, not an edit-triggered auto-commit. */
  updateSet: (
    entryId: string,
    setId: string,
    input: AddSetInput,
  ) => Promise<void>;
  clearJustRegisteredWorkout: () => void;
  clearLastAddedSetId: () => void;
  /** FR-028: loads `pendingDraft` as the active `draft` and clears it,
   * queued against `discardPendingDraft` (below) so whichever of the two
   * runs first wins and the other becomes a no-op — never both. A no-op
   * if there is none. */
  recoverPendingDraft: () => Promise<void>;
  /** FR-028: removes `pendingDraft` from storage and clears it, leaving the
   * active `draft` untouched; queued against `recoverPendingDraft` (same
   * reason). A no-op if there is none. */
  discardPendingDraft: () => Promise<void>;
  /** Saves the active draft again after a failed change. */
  retrySave: () => Promise<void>;
  /** After a `'conflict'`: saves the workout on the form over what the other
   * window stored. One logged or discarded there is saved as a new one, so a
   * logged workout is never written over. */
  keepFormDraft: () => Promise<void>;
  /** After a `'conflict'`: shows the stored draft instead, or an empty form if
   * there is none. */
  takeStoredDraft: () => Promise<void>;
  /** FR-027: the only way a Session is created from this screen. A failure
   * leaves the draft as it was and sets `saveFailure`. Queued
   * behind any outstanding draft write and re-checks the active draft's
   * identity once its turn comes up, so a debounced commit still in
   * flight can't be resurrected by this call, and a double-tap can't
   * register the same draft twice. A no-op
   * while the active draft has no block at all (`draftHasContent`) —
   * callers/UI must not offer this control until then, per FR-019's
   * "unavailable rather than rejected" convention. */
  /** `false` when nothing was logged: the save failed, or the form changed
   * before its turn came. */
  registerWorkout: () => Promise<boolean>;
  searchExercises: (query: string) => Exercise[];
  createExercise: (input: CreateExerciseInput) => Promise<Exercise>;
  editExercise: (
    exerciseId: ExerciseId,
    changes: ExerciseChanges,
  ) => Promise<EditExerciseResult>;
  /** Edits several exercises at once, all or none (spec 018). */
  editExercises: (
    ids: ExerciseId[],
    changes: Omit<ExerciseChanges, 'canonicalName'>,
  ) => Promise<void>;
  /** Leaves the exercises of these categories without one (spec 018). */
  deleteCategories: (names: string[]) => Promise<void>;
  /** Renames or recolours a category in all its exercises (spec 016). */
  editCategory: (
    name: string,
    changes: Partial<ExerciseCategory>,
  ) => Promise<void>;
  suggestFreeTextLoads: (exerciseId: ExerciseId) => string[];
  addBlock: (
    name: string | undefined,
    type: DraftBlock['type'],
  ) => Promise<void>;
  renameBlock: (blockId: string, name: string | undefined) => Promise<void>;
  reorderBlock: (fromIndex: number, toIndex: number) => Promise<void>;
  reorderBlockExercise: (
    blockId: string,
    fromIndex: number,
    toIndex: number,
  ) => Promise<void>;
  moveExerciseAcrossBlocks: (
    fromBlockId: string,
    entryId: string,
    toBlockId: string,
    toIndex?: number,
  ) => Promise<void>;
  deleteBlock: (blockId: string) => Promise<void>;
  deleteExerciseEntry: (blockId: string, entryId: string) => Promise<void>;
  deleteSet: (blockId: string, entryId: string, setId: string) => Promise<void>;
  undo: (id: string) => Promise<void>;
  /** ADR-0026: reverts the most recent change, however old. */
  undoLast: () => Promise<void>;
  /** ADR-0026: makes an exercise edit made from this session undoable. */
  recordExerciseEdit: (edit: ExerciseEdit) => void;
  /** Puts an exercise back as it was, returning every exercise changed. */
  restoreExercise: (edit: ExerciseEdit) => Promise<Exercise[]>;
  mergeExercises: (
    survivorId: ExerciseId,
    loserId: ExerciseId,
  ) => Promise<void>;
  deleteExerciseCascade: (
    exerciseId: ExerciseId,
    hasHistory: boolean,
    confirmed: boolean,
  ) => Promise<void>;
}

export type SetState = Parameters<StateCreator<LoggingSessionState>>[0];
export type GetState = Parameters<StateCreator<LoggingSessionState>>[1];
