/**
 * FR-007/009: export all data (JSON, the primary interchange file) and
 * export for spreadsheet (CSV, one-way). No preview — export has nothing
 * to confirm (spec.md User Story 1). A failure is said, or the user would
 * believe there is a backup (spec 020 FR-008).
 */
import { useState } from 'react';
import { requireStorage } from '@/application/storage-access';
import { useUnreadableFiles } from '@/application/storage-status-store';
import { requireFileExchange } from '@/application/file-exchange-access';
import { FULL_RANGE } from '@/application/date-range';
import { buildExportFile } from '@/application/data-transfer/export-file';
import { buildTabularExport } from '@/application/data-transfer/tabular-export';

function timestampForFilename(date: Date): string {
  return date.toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

type ExportKind = 'json' | 'csv';

async function exportJson(): Promise<void> {
  const storage = requireStorage();
  const now = new Date();
  const [sessions, exercises, settings, loggingDraft] = await Promise.all([
    storage.listSessions(FULL_RANGE),
    storage.listExercises(),
    storage.getSettings(),
    storage.getDraft(),
  ]);
  const file = buildExportFile({
    sessions,
    exercises,
    settings,
    loggingDraft,
    now,
  });
  await requireFileExchange().saveFile(
    `gym-log-export-${timestampForFilename(now)}.json`,
    JSON.stringify(file, null, 2),
    'application/json',
  );
}

async function exportCsv(): Promise<void> {
  const storage = requireStorage();
  const [sessions, exercises] = await Promise.all([
    storage.listSessions(FULL_RANGE),
    storage.listExercises(),
  ]);
  await requireFileExchange().saveFile(
    `gym-log-sessions-${timestampForFilename(new Date())}.csv`,
    buildTabularExport(sessions, exercises),
    'text/csv',
  );
}

const EXPORTS = { json: exportJson, csv: exportCsv };

export function ExportControls() {
  const unreadable = useUnreadableFiles();
  const [busy, setBusy] = useState<ExportKind | undefined>(undefined);
  const [failed, setFailed] = useState<ExportKind | undefined>(undefined);

  async function run(kind: ExportKind): Promise<void> {
    setBusy(kind);
    setFailed(undefined);
    try {
      await EXPORTS[kind]();
    } catch (error) {
      console.error('Failed to export', error);
      setFailed(kind);
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <>
      {unreadable.length > 0 && (
        <p role="note" className="settings-message">
          An export leaves out the files that couldn&rsquo;t be used:{' '}
          {unreadable.join(', ')}. Copy them from your folder to keep them.
        </p>
      )}
      {failed && (
        <div className="settings-preview" role="alert">
          <p>The export wasn’t saved.</p>
          <button
            type="button"
            className="button"
            onClick={() => void run(failed)}
          >
            Try again
          </button>
        </div>
      )}
      <div className="settings-button-group">
        <button
          type="button"
          className="button button--primary"
          disabled={busy !== undefined}
          onClick={() => void run('json')}
        >
          {busy === 'json' ? 'Exporting…' : 'Export data'}
        </button>
        <button
          type="button"
          className="button"
          disabled={busy !== undefined}
          onClick={() => void run('csv')}
        >
          {busy === 'csv' ? 'Exporting…' : 'Export for spreadsheet'}
        </button>
      </div>
    </>
  );
}
