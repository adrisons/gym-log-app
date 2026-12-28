/**
 * FR-016/017/018/019/020/021: metric + range selectors, a Recharts line
 * chart, personal-record markers, and FR-021's one-sentence explanation
 * when e1RM is unavailable for this exercise.
 */
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useId } from 'react';
import { groupChartPoints } from '@/application/progression/chart-points';
import type { MeasuredPoint } from '@/application/progression/chart-points';
import { E1RM_UNAVAILABLE_REASON } from '@/application/progression/progression-series';
import type {
  ProgressionMetric,
  ProgressionRange,
  ProgressionSeries,
} from '@/application/progression/progression-series';
import {
  formatDiaryDate,
  formatShortDate,
} from '@/presentation/design/format-date';
import { describeSeries } from './describe-series';
import './progression.css';

const METRIC_LABELS: Record<ProgressionMetric, string> = {
  e1rm: 'Estimated 1RM',
  topLoad: 'Top load',
  tonnage: 'Tonnage',
  repsAtLoad: 'Reps at fixed load',
  bodyweightLoad: 'Added weight',
  bestReps: 'Most reps in a set',
  totalReps: 'Reps in a session',
};

const RANGE_LABELS: Record<ProgressionRange, string> = {
  '3m': '3 months',
  '6m': '6 months',
  '12m': '1 year',
  all: 'All',
};

export interface ProgressionChartProps {
  series: ProgressionSeries;
  /** What this exercise's kind offers (spec 017 FR-004..006). */
  metrics: ProgressionMetric[];
  showE1rmReason: boolean;
  metric: ProgressionMetric;
  range: ProgressionRange;
  onMetricChange: (metric: ProgressionMetric) => void;
  onRangeChange: (range: ProgressionRange) => void;
}

export function ProgressionChart({
  series,
  metrics,
  showE1rmReason,
  metric,
  range,
  onMetricChange,
  onRangeChange,
}: ProgressionChartProps) {
  const descriptionId = useId();
  const measured = series.chartPoints.filter(
    (point): point is MeasuredPoint => point.value !== undefined,
  );
  const grouped = groupChartPoints(measured);
  const plotted = (points: MeasuredPoint[]) =>
    points
      .map((point) => ({
        date: point.dateTime,
        value: Math.round(point.value * 10) / 10,
        isPersonalRecord: point.isPersonalRecord,
      }))
      .reverse();
  const chartData = plotted(grouped.points);

  return (
    <section className="progression-chart">
      <div className="progression-chart__controls">
        <label className="field-label">
          <span>Metric</span>
          <select
            className="field-input"
            value={metric}
            onChange={(event) =>
              onMetricChange(event.target.value as ProgressionMetric)
            }
          >
            {metrics.map((m) => (
              <option key={m} value={m}>
                {METRIC_LABELS[m]}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          <span>Range</span>
          <select
            className="field-input"
            value={range}
            onChange={(event) =>
              onRangeChange(event.target.value as ProgressionRange)
            }
          >
            {(Object.keys(RANGE_LABELS) as ProgressionRange[]).map((r) => (
              <option key={r} value={r}>
                {RANGE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {showE1rmReason && (
        <p className="progression-chart__unavailable-reason">
          {E1RM_UNAVAILABLE_REASON}
        </p>
      )}

      {chartData.length === 0 ? (
        <p className="empty-text">
          No values to chart for this metric in this range.
        </p>
      ) : (
        <div className="card progression-chart__plot">
          <p className="progression-chart__unit">
            {METRIC_LABELS[metric]} ({series.unit})
          </p>
          <p id={descriptionId} className="visually-hidden">
            {describeSeries(plotted(measured), series.unit)}
          </p>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart
              data={chartData}
              aria-label={`${METRIC_LABELS[metric]} chart`}
              aria-describedby={descriptionId}
            >
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={formatShortDate}
                tickLine={false}
                padding={{ left: 8, right: 8 }}
              />
              <YAxis width="auto" tickLine={false} axisLine={false} />
              <Tooltip
                labelFormatter={(date) => formatDiaryDate(String(date))}
                formatter={(value) => [
                  `${value} ${series.unit}`,
                  METRIC_LABELS[metric],
                ]}
              />
              <Line
                type="monotone"
                dataKey="value"
                connectNulls={false}
                dot={(props: {
                  cx?: number;
                  cy?: number;
                  payload?: { isPersonalRecord?: boolean };
                }) => {
                  const { cx, cy, payload } = props;
                  if (cx === undefined || cy === undefined) return <g />;
                  return (
                    <circle
                      key={`${cx}-${cy}`}
                      cx={cx}
                      cy={cy}
                      r={payload?.isPersonalRecord ? 6 : 3}
                      className={
                        payload?.isPersonalRecord
                          ? 'progression-chart__pr-dot'
                          : 'progression-chart__dot'
                      }
                    />
                  );
                }}
              />
            </LineChart>
          </ResponsiveContainer>
          {grouped.period && (
            <p className="progression-chart__grouping">
              Older than 3 months: each point is the best session of its{' '}
              {grouped.period}.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
