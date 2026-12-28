/**
 * FR-014/020: one row per session, reverse chronological, with a
 * personal-record visual mark.
 */
import {
  formatEffort,
  formatLoad,
  formatVolume,
} from '@/application/logging/view-models';
import type { ProgressionListRow } from '@/application/progression/progression-series';
import { formatDiaryDate } from '@/presentation/design/format-date';
import { useGrowingCount } from '@/presentation/design/use-growing-count';
import './progression.css';

export interface ProgressionListProps {
  rows: ProgressionListRow[];
}

export function ProgressionList({ rows }: ProgressionListProps) {
  // A long history completes in steps (spec 024 FR-001). One list per screen,
  // so it never starts over: a new metric only moves the record's mark.
  const count = useGrowingCount(rows.length, '');
  return (
    <ul className="list progression-list">
      {rows.slice(0, count).map((row) => (
        <li
          key={row.sessionId}
          className="list-row progression-list__row"
          data-personal-record={row.isPersonalRecord || undefined}
        >
          <span className="progression-list__date">
            {formatDiaryDate(row.dateTime)}
          </span>
          {row.isPersonalRecord && (
            <span
              className="progression-list__pr-badge"
              aria-label="Personal record"
            >
              PR
            </span>
          )}
          <span className="progression-list__details">
            {row.bestSet ? (
              <>
                <span>{formatLoad(row.bestSet.load)}</span>
                <span>{formatVolume(row.bestSet.volume)}</span>
                {row.bestSet.effort !== undefined && (
                  <span>{formatEffort(row.bestSet.effort)}</span>
                )}
                <span>
                  {row.setCount} {row.setCount === 1 ? 'set' : 'sets'}
                </span>
              </>
            ) : (
              <span>No working sets</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
