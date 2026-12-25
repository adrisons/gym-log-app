/** Names the files the app skipped or kept aside, so a missing workout has an
 * explanation (spec 013 FR-007). */
import { useState } from 'react';
import { useStorageStatusStore } from '@/application/storage-status-store';
import { Banner } from '@/presentation/design/banner';

/** Enough to act on; the rest are one tap away. */
const NAMES_SHOWN = 3;

export function UnreadableFilesNotice() {
  const status = useStorageStatusStore((s) => s.status);
  // What was hidden, not whether: a new damaged file is worth saying.
  const [hidden, setHidden] = useState('');
  const [showAll, setShowAll] = useState(false);
  const files = status?.kind === 'file-system' ? status.unreadableFiles : [];
  const key = files.join();
  if (files.length === 0 || key === hidden) return null;

  const shown = showAll ? files : files.slice(0, NAMES_SHOWN);
  const more = files.length - shown.length;
  return (
    <Banner
      label="Files not shown"
      actions={
        <>
          {more > 0 && (
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setShowAll(true)}
            >
              Show all
            </button>
          )}
          <button
            type="button"
            className="button button--quiet"
            onClick={() => setHidden(key)}
          >
            Hide
          </button>
        </>
      }
    >
      <p>
        {files.length === 1 ? 'A file' : `${files.length} files`} in your folder
        couldn&rsquo;t be used, so what{' '}
        {files.length === 1 ? 'it holds' : 'they hold'} isn&rsquo;t shown.
        Nothing was deleted: {shown.join(', ')}
        {more > 0 && ` and ${more} more`}.
      </p>
    </Banner>
  );
}
