/**
 * The progress, plateau and push/pull cards, one design each. Their wording
 * is a fixed template filled with computed numbers (spec 005 FR-014).
 */
import { Link } from 'react-router-dom';
import type { PerExerciseProgressCard } from '@/application/insights/per-exercise-progress';
import type { PlateauCard } from '@/application/insights/plateau';
import type { PushPullBalanceResult } from '@/application/insights/push-pull-balance';
import { formatDiaryDate } from '@/presentation/design/format-date';

const period = (start: string, end: string): string =>
  `${formatDiaryDate(`${start.slice(0, 10)}T12:00:00`)} to ${formatDiaryDate(`${end.slice(0, 10)}T12:00:00`)}`;

const link = (exerciseId: string) => ({
  to: `/exercises/${exerciseId}/progression`,
  state: { from: '/insights' },
});

export function ProgressCard({ card }: { card: PerExerciseProgressCard }) {
  const { percentChange, initialValue, finalValue } = card.trend;
  const change = Math.abs(percentChange);
  const arrow = percentChange > 0 ? '↑' : percentChange < 0 ? '↓' : '→';
  const claim =
    percentChange === 0
      ? `${card.exerciseName} is unchanged`
      : `${card.exerciseName} is ${percentChange > 0 ? 'up' : 'down'} ${change}%`;
  const max = Math.max(initialValue, finalValue);
  return (
    <Link
      {...link(card.exerciseId)}
      className="card insight-link progress-card"
    >
      <span className="progress-card__body">
        <span className="insight-figure" aria-hidden="true">
          {arrow} {change}%
        </span>
        <span>
          <span className="insight-claim">{claim}</span>
          <span className="insight-meta">
            {period(card.trend.periodStart, card.trend.periodEnd)} ·{' '}
            {card.trend.sessionCount} sessions
          </span>
        </span>
      </span>
      <span className="progress-card__bars" aria-hidden="true">
        {[
          ['Start', initialValue],
          ['Now', finalValue],
        ].map(([name, value]) => (
          <span key={name} className="progress-card__row">
            <span className="insight-meta">{name}</span>
            <span
              className="progress-card__bar"
              style={{ width: `${(Number(value) / max) * 100}%` }}
            />
          </span>
        ))}
      </span>
    </Link>
  );
}

export function PlateauInsightCard({ card }: { card: PlateauCard }) {
  return (
    <Link {...link(card.exerciseId)} className="card insight-link plateau-card">
      <span className="plateau-card__line" aria-hidden="true" />
      <span className="insight-claim">
        {card.exerciseName} has been flat ({card.trend.percentChange}%) over the
        last 8 weeks
      </span>
      <span className="insight-meta">
        {period(card.trend.periodStart, card.trend.periodEnd)} ·{' '}
        {card.trend.sessionCount} sessions
      </span>
    </Link>
  );
}

export function BalanceCard({ result }: { result: PushPullBalanceResult }) {
  const total = result.pushCount + result.pullCount;
  const push = Math.round((result.pushCount / total) * 100);
  return (
    <Link to="/diary" className="card insight-link">
      <span className="insight-claim">
        {push}% push, {100 - push}% pull
      </span>
      <span className="balance-bar" aria-hidden="true">
        <span className="balance-bar__push" style={{ width: `${push}%` }} />
        <span className="balance-bar__pull" />
      </span>
      <span className="insight-meta">
        {period(result.periodStart, result.periodEnd)} · {total} classified sets
      </span>
    </Link>
  );
}
