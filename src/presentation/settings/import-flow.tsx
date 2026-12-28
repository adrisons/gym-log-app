/**
 * FR-010/011: import — pick a file, validate/migrate it, show an
 * add/replace preview, and apply nothing until the user explicitly
 * confirms (contracts/screen-contracts.md).
 */
import { useStorageDurabilityStore } from '@/application/storage-durability-store';
import { useCallback, useState } from 'react';
import { useFolderOpened } from './use-folder-opened';
import { finishesLaterMessage } from './finishes-later';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { useLoggingSession } from '@/application/logging/logging-store';
import { useSettingsStore } from '@/application/settings-store';
import { willFinishLater } from '@/application/errors';
import { requireStorage } from '@/application/storage-access';
import { requireFileExchange } from '@/application/file-exchange-access';
import { prepareImport } from '@/application/data-transfer/apply-import';
import { FileTooLargeError } from '@/application';
import type { PreparedImport } from '@/application/data-transfer/apply-import';

/** Far above any real export: years of training take a few MB. */
const MAX_IMPORT_MB = 50;

type FlowState =
  | { step: 'idle' }
  | { step: 'error'; message: string }
  | { step: 'preview'; prepared: PreparedImport }
  | { step: 'applying'; prepared: PreparedImport }
  | { step: 'done' };

export interface ImportFlowProps {
  /** Called once `commit()` has landed — the caller refreshes whatever
   * in-memory state (Settings store, theme) still holds the
   * pre-import snapshot. */
  onImported: () => void | Promise<void>;
}

function describeSingleton(
  name: string,
  singleton: { present: boolean; willReplace: boolean },
): string | undefined {
  if (!singleton.present) return undefined;
  return singleton.willReplace
    ? `${name} will be replaced.`
    : `${name} will be added.`;
}

function messageFor(error: unknown): string {
  if (error instanceof FileTooLargeError) {
    return `That file is over ${MAX_IMPORT_MB} MB, too big to be an export from this app. Choose another one.`;
  }
  if (willFinishLater(error)) {
    return finishesLaterMessage('The import', error);
  }
  return error instanceof Error
    ? error.message
    : 'Something went wrong reading that file.';
}

const FOLDER_OPENED: FlowState = {
  step: 'error',
  message:
    'Your folder was opened, so the import may change other things now. Choose the file again.',
};

const timesOpened = () => useStorageStatusStore.getState().timesReconnected;

/** Whatever the import replaces goes through its store, or what the store was
 * about to save would replace it back. */
function commitThroughStores({
  commit,
  preview,
}: PreparedImport): Promise<void> {
  const withSettings = () =>
    preview.settings.present
      ? useSettingsStore.getState().replaceStored(commit)
      : commit();
  return preview.loggingDraft.present
    ? useLoggingSession.getState().replaceStored(withSettings)
    : withSettings();
}

export function ImportFlow({ onImported }: ImportFlowProps) {
  const [state, setState] = useState<FlowState>({ step: 'idle' });
  useFolderOpened(
    useCallback(() => {
      setState((current) =>
        current.step === 'preview' ? FOLDER_OPENED : current,
      );
    }, []),
  );

  async function pickAndPrepare(): Promise<void> {
    try {
      const picked = await requireFileExchange().pickFile(
        'application/json',
        MAX_IMPORT_MB * 1024 * 1024,
      );
      if (!picked) return; // cancelled — no-op

      const opened = timesOpened();
      const result = await prepareImport(requireStorage(), picked.content);
      if (opened !== timesOpened()) {
        setState(FOLDER_OPENED);
        return;
      }
      if (!result.ok) {
        setState({ step: 'error', message: result.message });
        return;
      }
      setState({ step: 'preview', prepared: result.prepared });
    } catch (error) {
      // Picker/read failures, and failures reading the local snapshot
      // inside prepareImport, are not ImportValidationResult failures —
      // without this catch they reject pickAndPrepare() unhandled.
      setState({ step: 'error', message: messageFor(error) });
    }
  }

  async function confirm(prepared: PreparedImport): Promise<void> {
    // Asked inside the tap that brings the data in.
    void useStorageDurabilityStore.getState().request();
    setState({ step: 'applying', prepared });
    try {
      await commitThroughStores(prepared);
    } catch (error) {
      // A rejected commit() must not leave the flow stuck on "Importing…"
      // forever, nor produce an unhandled rejection
      // — the screen contract still requires the StorageError
      // message surfaced, same as a validation failure.
      setState({ step: 'error', message: messageFor(error) });
      if (willFinishLater(error)) await onImported();
      return;
    }
    setState({ step: 'done' });
    await onImported();
  }

  return (
    <div>
      <button
        type="button"
        className="button"
        disabled={state.step === 'applying'}
        onClick={() => void pickAndPrepare()}
      >
        Import data
      </button>

      {state.step === 'error' && (
        <p role="alert" className="settings-message">
          {state.message}
        </p>
      )}

      {state.step === 'preview' && (
        <div className="settings-preview" role="status">
          <p>
            Sessions: {state.prepared.preview.sessions.toAdd} to add,{' '}
            {state.prepared.preview.sessions.toReplace} to replace.
          </p>
          <p>
            Exercises: {state.prepared.preview.exercises.toAdd} to add,{' '}
            {state.prepared.preview.exercises.toReplace} to replace.
          </p>
          {describeSingleton('Settings', state.prepared.preview.settings) && (
            <p>
              {describeSingleton('Settings', state.prepared.preview.settings)}
            </p>
          )}
          {state.prepared.preview.loggingDraft.present && (
            <p>Your in-progress, unsubmitted entry will be replaced.</p>
          )}
          {state.prepared.preview.schemaVersion.willMigrate && (
            <p>This file will be migrated to the current version.</p>
          )}
          <div className="settings-confirm-actions">
            <button
              type="button"
              className="button button--primary"
              onClick={() => void confirm(state.prepared)}
            >
              Confirm import
            </button>
            <button
              type="button"
              className="button"
              onClick={() => setState({ step: 'idle' })}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {state.step === 'applying' && <p role="status">Importing…</p>}
      {state.step === 'done' && (
        <p role="status" className="settings-message settings-message--success">
          Import complete.
        </p>
      )}
    </div>
  );
}
