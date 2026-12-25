/** Names the files the app skipped or kept aside, so a missing workout has an
 * explanation (spec 012 FR-007). */
import { useState } from 'react';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { Banner } from '@/presentation/design/banner';

/** Enough to act on; the rest are counted. */
const NAMES_SHOWN = 3;

export function UnreadableFilesNotice() {
  const status = useStorageStatusStore((s) => s.status);
  // What was hidden, not whether: a new damaged file is worth saying.
  const [hidden, setHidden] = useState('');
  const files = status?.kind === 'file-system' ? status.unreadableFiles : [];
  const key = files.join();
  if (files.length === 0 || key === hidden) return null;

  const more = files.length - NAMES_SHOWN;
  return (
    <Banner
      label="Files not shown"
      actions={
        <button
          type="button"
          className="button button--quiet"
          onClick={() => setHidden(key)}
        >
          Hide
        </button>
      }
    >
      <p>
        {files.length === 1 ? 'A file' : `${files.length} files`} in your folder
        couldn&rsquo;t be used, so what{' '}
        {files.length === 1 ? 'it holds' : 'they hold'} isn&rsquo;t shown.
        Nothing was deleted: {files.slice(0, NAMES_SHOWN).join(', ')}
        {more > 0 && ` and ${more} more`}.
      </p>
    </Banner>
  );
}
