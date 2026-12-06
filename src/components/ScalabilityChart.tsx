import { niceTicks } from "../lib";

type Series = { name: string; values: number[]; stroke: string; dashed?: boolean };

/** Small categorical line chart (x = processor counts). */
export function LineChart({
  title,
  xValues,
  series,
  formatY,
}: {
  title: string;
  xValues: number[];
  series: Series[];
  formatY: (v: number) => string;
}) {
  const w = 360;
  const h = 200;
  const pad = { t: 12, r: 12, b: 34, l: 52 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  const ticks = niceTicks(Math.max(...series.flatMap((s) => s.values), 0));
  const yMax = ticks[ticks.length - 1];
  const x = (i: number) => pad.l + (xValues.length > 1 ? (i / (xValues.length - 1)) * iw : iw / 2);
  const y = (v: number) => pad.t + ih - (v / yMax) * ih;

  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 text-sm font-medium text-ink">{title}</figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={`${title}. Values are listed in the table below.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="var(--color-line)" />
            <text x={pad.l - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize="10" fill="var(--color-muted)" className="num">
              {formatY(t)}
            </text>
          </g>
        ))}
        {xValues.map((p, i) => (
          <text key={i} x={x(i)} y={h - 16} textAnchor="middle" fontSize="10" fill="var(--color-muted)" className="num">
            {p}
          </text>
        ))}
        <text x={pad.l + iw / 2} y={h - 2} textAnchor="middle" fontSize="10" fill="var(--color-faint)">
          MPI processes
        </text>
        {series.map((s) => (
          <g key={s.name}>
            <polyline
              points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
              fill="none"
              stroke={s.stroke}
              strokeWidth="2"
              strokeDasharray={s.dashed ? "4 4" : undefined}
            />
            {!s.dashed &&
              s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3" fill={s.stroke} />)}
          </g>
        ))}
      </svg>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {series.map((s) => (
          <li key={s.name} className="flex items-center gap-1.5">
            <svg width="16" height="4" aria-hidden="true">
              <line x1="0" x2="16" y1="2" y2="2" stroke={s.stroke} strokeWidth="2" strokeDasharray={s.dashed ? "4 3" : undefined} />
            </svg>
            {s.name}
          </li>
        ))}
      </ul>
    </figure>
  );
}
