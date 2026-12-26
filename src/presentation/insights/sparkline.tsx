/** A metric over an exercise's latest sessions: a line with one dot per
 * session, the record's filled. */
const WIDTH = 120;
const HEIGHT = 48;
const PADDING = 6;

export function Sparkline({
  values,
  highlightIndex,
  label,
}: {
  values: number[];
  highlightIndex: number;
  label: string;
}) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const step = (WIDTH - PADDING * 2) / Math.max(values.length - 1, 1);
  const points = values.map((value, i) => ({
    x: PADDING + i * step,
    y: HEIGHT - PADDING - ((value - min) / span) * (HEIGHT - PADDING * 2),
  }));

  return (
    <svg
      className="sparkline"
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
    >
      <polyline
        className="sparkline__line"
        points={points.map((p) => `${p.x},${p.y}`).join(' ')}
      />
      {points.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r={i === highlightIndex ? 5 : 3}
          className={
            i === highlightIndex
              ? 'sparkline__dot sparkline__dot--record'
              : 'sparkline__dot'
          }
        />
      ))}
    </svg>
  );
}
