const COLORS = ["#2468a8", "#19a974", "#e3a021", "#dc5a5a", "#7c5cbf", "#94a3b8", "#0e7490", "#b45309", "#be185d", "#4d7c0f", "#4338ca", "#7f1d1d"];
const OUTER = 100;
const LABEL_RADIUS = 66;
/** Irisan lebih kecil dari ini tidak muat memuat angka persen. */
const MIN_LABEL_SHARE = 0.07;

const at = (turn: number, r: number) => [r * Math.sin(turn * 2 * Math.PI), -r * Math.cos(turn * 2 * Math.PI)] as const;
const xy = ([x, y]: readonly [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`;

/** Pie chart SVG: persen di tiap irisan, hover menampilkan entitas dan jumlahnya. */
export function PieChart({
  data,
  label,
  format = String,
}: {
  data: { label: string; total: number }[];
  label: string;
  /** Tampilan angka di legenda dan tooltip, mis. Rupiah. */
  format?: (total: number) => string;
}) {
  const sum = data.reduce((s, d) => s + d.total, 0);
  const slices = data.map((d, i) => {
    const start = data.slice(0, i).reduce((s, x) => s + x.total, 0) / sum;
    const share = d.total / sum;
    const pct = Math.round(share * 100);
    const end = start + Math.min(share, 0.9999);
    const large = share > 0.5 ? 1 : 0;
    return {
      ...d,
      share,
      pct,
      tip: `${d.label}: ${format(d.total)} (${pct}%)`,
      color: COLORS[i % COLORS.length],
      path: `M0 0 L${xy(at(start, OUTER))} A${OUTER} ${OUTER} 0 ${large} 1 ${xy(at(end, OUTER))} Z`,
      mid: at(start + share / 2, LABEL_RADIUS),
    };
  });
  return (
    <div className="pie-chart">
      <svg className="pie-chart-disc" viewBox="-100 -100 200 200" role="img" aria-label={label}>
        {slices.map((s) => (
          <g key={s.label} className="pie-slice">
            <title>{s.tip}</title>
            <path d={s.path} fill={s.color} stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
            {s.share >= MIN_LABEL_SHARE && (
              <text x={s.mid[0]} y={s.mid[1]} className="pie-slice-pct">{s.pct}%</text>
            )}
          </g>
        ))}
      </svg>
      <ul className="pie-chart-legend">
        {slices.map((s) => (
          <li key={s.label} title={s.tip}>
            <i style={{ background: s.color }} aria-hidden="true" />
            <span>{s.label}</span>
            <strong>{format(s.total)}</strong>
            <em>{s.pct}%</em>
          </li>
        ))}
      </ul>
    </div>
  );
}
