export type PieSlice = { label: string; value: number; color: string };

/** Diagram lingkaran sederhana dengan legenda; angka tiap irisan tertulis di legenda. */
export function PieChart({ data, label }: { data: PieSlice[]; label: string }) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  let offset = 0;
  return (
    <div className="pie-chart">
      <svg viewBox="0 0 42 42" role="img" aria-label={label}>
        <circle cx="21" cy="21" r="15.915" fill="none" stroke="var(--slate-100)" strokeWidth="6" />
        {total > 0 &&
          data
            .filter((d) => d.value > 0)
            .map((d) => {
              const share = (d.value / total) * 100;
              const circle = (
                <circle
                  key={d.label}
                  cx="21"
                  cy="21"
                  r="15.915"
                  fill="none"
                  stroke={d.color}
                  strokeWidth="6"
                  strokeDasharray={`${share} ${100 - share}`}
                  strokeDashoffset={25 - offset}
                />
              );
              offset += share;
              return circle;
            })}
        <text x="21" y="22.5" textAnchor="middle" fontSize="6" fontWeight="700" fill="var(--slate-700)">{total}</text>
      </svg>
      <ul>
        {data.map((d) => (
          <li key={d.label}>
            <span className="pie-dot" style={{ background: d.color }} aria-hidden="true" />
            {d.label}
            <strong>{d.value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
