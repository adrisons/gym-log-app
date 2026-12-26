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
import './progression.css';

export interface ProgressionListProps {
  rows: ProgressionListRow[];
}

export function ProgressionList({ rows }: ProgressionListProps) {
  return (
    <ul className="list progression-list">
      {rows.map((row) => (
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
