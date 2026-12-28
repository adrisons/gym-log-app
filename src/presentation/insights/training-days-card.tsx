/**
 * The trained-days chart (spec 015 FR-005): one bar per day, week or month,
 * as tall as its number of sets. Tapping a bar names it.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { buildTrainingDays } from '@/application/insights/training-days';
import type {
  TrainingBucket,
  TrainingRange,
} from '@/application/insights/training-days';
import type { ConsistencyResult } from '@/application/insights/consistency';
import type { Session } from '@/application/logging/use-cases';
import {
  formatShortDate,
  formatShortMonth,
} from '@/presentation/design/format-date';
import { Icon } from '@/presentation/design/icons';
import type { IconName } from '@/presentation/design/icons';

const RANGES: { range: TrainingRange; label: string; name: string }[] = [
  { range: '1m', label: '1M', name: 'Last 30 days' },
  { range: '6m', label: '6M', name: 'Last 26 weeks' },
  { range: '1y', label: '1Y', name: 'Last 12 months' },
];

function bucketName(range: TrainingRange, start: Date): string {
  if (range === '1y') return formatShortMonth(start);
  if (range === '6m') return `Week of ${formatShortDate(start)}`;
  return formatShortDate(start);
}

const plural = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

export function TrainingDaysCard({
  sessions,
  firstDayOfWeek,
  consistency,
}: {
  sessions: Session[];
  firstDayOfWeek: 'monday' | 'sunday';
  consistency: ConsistencyResult | undefined;
}) {
  const [range, setRange] = useState<TrainingRange>('1m');
  const [picked, setPicked] = useState<number>();
  const data = buildTrainingDays(sessions, range, firstDayOfWeek);
  const max = Math.max(1, ...data.buckets.map((b) => b.sets));
  const describe = (bucket: TrainingBucket): string =>
    [
      bucketName(range, bucket.start),
      ...(range === '1m' ? [] : [plural(bucket.daysTrained, 'day')]),
      plural(bucket.sets, 'set'),
    ].join(' · ');
  const selected = data.buckets.find((b) => b.start.getTime() === picked);
  const first = data.buckets[0]!.start;
  const unit = { '1m': 'day', '6m': 'week', '1y': 'month' }[range];
  // Bars are too narrow to aim at, so the arrows walk them too.
  const trained = data.buckets.filter((b) => b.daysTrained > 0);
  const at = trained.findIndex((b) => b.start.getTime() === picked);
  const previous = at === -1 ? trained.at(-1) : trained[at - 1];
  const next = at === -1 ? undefined : trained[at + 1];
  const stepButton = (
    label: string,
    icon: IconName,
    target: TrainingBucket | undefined,
  ) => (
    <button
      type="button"
      className="icon-button"
      aria-label={label}
      disabled={!target}
      onClick={() => setPicked(target!.start.getTime())}
    >
      <Icon name={icon} />
    </button>
  );

  return (
    <section className="card training" aria-label="Trained days">
      <div className="training__ranges" role="group" aria-label="Chart range">
        {RANGES.map((option) => (
          <button
            key={option.range}
            type="button"
            className="button training__range"
            aria-pressed={range === option.range}
            // Starts with what the button shows, so saying it finds it.
            aria-label={`${option.label}, ${option.name}`}
            onClick={() => {
              setRange(option.range);
              setPicked(undefined);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>

      <p>
        <span className="insight-figure">{data.daysTrained}</span>{' '}
        <span className="detail">
          {data.daysTrained === 1 ? 'day' : 'days'} trained
        </span>
        <span className="insight-meta" aria-live="polite">
          {selected
            ? describe(selected)
            : `${range === '1y' ? formatShortMonth(first) : formatShortDate(first)} to today`}
        </span>
      </p>

      <div className="training__steps">
        {stepButton(`Previous trained ${unit}`, 'arrow-left', previous)}
        {stepButton(`Next trained ${unit}`, 'move-to', next)}
      </div>

      <div className="training__bars">
        {data.buckets.map((bucket) =>
          bucket.daysTrained === 0 ? (
            <span key={bucket.start.getTime()} className="training__slot" />
          ) : (
            <button
              key={bucket.start.getTime()}
              type="button"
              className="training__slot training__day"
              aria-label={describe(bucket)}
              aria-pressed={picked === bucket.start.getTime()}
              onClick={() => setPicked(bucket.start.getTime())}
              onFocus={() => setPicked(bucket.start.getTime())}
            >
              <span
                className="training__bar"
                style={{ height: `${(bucket.sets / max) * 100}%` }}
              />
            </button>
          ),
        )}
      </div>
      <p className="training__axis insight-meta">
        <span>
          {range === '1y' ? formatShortMonth(first) : formatShortDate(first)}
        </span>
        <span>Height: sets (up to {max})</span>
        <span>Today</span>
      </p>

      <p className="insight-meta">
        {consistency
          ? `You've trained in ${consistency.trainedWeeks} of the last ${consistency.totalWeeks} weeks`
          : 'Log sessions across at least 4 weeks to see your consistency.'}
      </p>
      <Link to="/diary" className="button button--quiet training__diary">
        Open diary
      </Link>
    </section>
  );
}
