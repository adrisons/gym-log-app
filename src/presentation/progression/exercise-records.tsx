/**
 * Spec 013 FR-004..008: an exercise's records and, for weight exercises, its
 * accumulated-work facts. Fixed templates around computed numbers
 * (`docs/requirements.md` §5.6).
 */
import type {
  ExerciseFacts,
  ExerciseRecord,
} from '@/application/progression/exercise-detail';
import type { WeightUnit } from '@/application/progression/weight-unit';
import { formatVolume } from '@/application/logging/view-models';
import { formatDiaryDate } from '@/presentation/design/format-date';
import { formatNumber } from './format-number';
import './progression.css';

function describe(
  record: ExerciseRecord,
  unit: WeightUnit,
): { label: string; figure: string; from: string | undefined } {
  const { value, set } = record;
  const volume = set?.volume && formatVolume(set.volume);
  switch (record.type) {
    case 'heaviestWeight':
      return {
        label: 'Heaviest weight',
        figure: `${formatNumber(value)} ${unit}`,
        from: volume,
      };
    case 'e1rm':
      return {
        label: 'Estimated 1RM',
        figure: `${formatNumber(value)} ${unit}`,
        from:
          set?.load.kind === 'weight'
            ? `from ${formatNumber(set.load.value)} ${unit} × ${volume}`
            : undefined,
      };
    case 'bodyweightLoad':
      if (value === 0) {
        return { label: 'Best load', figure: 'Bodyweight', from: volume };
      }
      return {
        label: value > 0 ? 'Most added weight' : 'Least assistance',
        figure: `${value > 0 ? '+' : '−'}${formatNumber(Math.abs(value))} kg`,
        from: volume,
      };
    case 'bestReps':
      return {
        label: 'Most reps in a set',
        figure: formatNumber(value),
        from: undefined,
      };
    case 'totalReps':
      return {
        label: 'Most reps in a session',
        figure: formatNumber(value),
        from: undefined,
      };
  }
}

export interface ExerciseRecordsProps {
  exerciseName: string;
  records: ExerciseRecord[];
  facts: ExerciseFacts | undefined;
  unit: WeightUnit;
}

export function ExerciseRecords({
  exerciseName,
  records,
  facts,
  unit,
}: ExerciseRecordsProps) {
  return (
    <section aria-label="Records" className="exercise-records">
      <dl className="exercise-records__list">
        {records.map((record) => {
          const { label, figure, from } = describe(record, unit);
          return (
            <div key={record.type} className="exercise-records__item">
              <dt>{label}</dt>
              <dd className="exercise-records__figure">{figure}</dd>
              <dd className="exercise-records__source">
                {from && <span>{from}</span>}
                <span>{formatDiaryDate(record.dateTime)}</span>
              </dd>
            </div>
          );
        })}
      </dl>
      {facts && facts.recentTonnage > 0 && (
        <p className="detail">
          You&rsquo;ve lifted {formatNumber(facts.recentTonnage)} {unit} in{' '}
          {exerciseName} in the last 30 days.
        </p>
      )}
      {facts && facts.totalReps > 0 && (
        <p className="detail">
          You&rsquo;ve done {formatNumber(facts.totalReps)}{' '}
          {facts.totalReps === 1 ? 'rep' : 'reps'} of {exerciseName} so far.
        </p>
      )}
    </section>
  );
}
