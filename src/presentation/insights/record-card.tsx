import { Link } from 'react-router-dom';
import type { RecentRecordEntry } from '@/application/insights/recent-records';
import type { ProgressionMetric } from '@/application/progression/progression-series';
import { formatDiaryDate } from '@/presentation/design/format-date';
import { Icon } from '@/presentation/design/icons';
import { Sparkline } from './sparkline';

const METRIC_LABELS: Record<ProgressionMetric, string> = {
  e1rm: 'Estimated 1RM',
  topLoad: 'Top load',
  tonnage: 'Tonnage',
  repsAtLoad: 'Reps at that load',
  bodyweightLoad: 'Added weight',
  bestReps: 'Most reps in a set',
  totalReps: 'Reps in a session',
};

const round = (value: number): number => Math.round(value * 10) / 10;

export function RecordCard({ record }: { record: RecentRecordEntry }) {
  const metric = METRIC_LABELS[record.metric];
  const sessions = record.trend.length;
  return (
    <Link
      to={`/exercises/${record.exerciseId}/progression`}
      state={{ from: '/insights', metric: record.metric }}
      className="card insight-link record-card"
    >
      <span className="record-card__header">
        <h3>{record.exerciseName}</h3>
        <Icon name="chevron-right" />
      </span>
      <span className="record-card__body">
        <span>
          <span className="insight-figure">{round(record.value)}</span>{' '}
          <span className="detail">{record.unit}</span>
          <span className="insight-meta">{metric} record</span>
        </span>
        <Sparkline
          values={record.trend}
          highlightIndex={record.recordIndex}
          label={`${metric} over ${sessions} sessions, from ${round(record.trend[0]!)} to ${round(record.trend.at(-1)!)}`}
        />
      </span>
      <span className="insight-meta">
        {formatDiaryDate(record.dateAchieved)} · {sessions} sessions
      </span>
    </Link>
  );
}
