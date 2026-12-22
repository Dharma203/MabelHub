/** Grafik batang vertikal sederhana; angka selalu tertulis tepat di atas ujung batang. */
export function BarChart({ data, label }: { data: { label: string; total: number }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.total));
  return (
    <ul className="bar-chart" aria-label={label}>
      {data.map((d) => (
        <li key={d.label}>
          <span className="bar-chart-track">
            <strong>{d.total}</strong>
            <span aria-hidden="true" style={{ height: `calc((100% - 18px) * ${d.total / max})` }} />
          </span>
          <small>{d.label}</small>
        </li>
      ))}
    </ul>
  );
}
