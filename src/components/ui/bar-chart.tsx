/** Grafik batang vertikal sederhana; angka selalu tertulis di atas batang. */
export function BarChart({ data, label }: { data: { label: string; total: number }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.total));
  return (
    <ul className="bar-chart" aria-label={label}>
      {data.map((d) => (
        <li key={d.label}>
          <strong>{d.total}</strong>
          <span className="bar-chart-track" aria-hidden="true"><span style={{ height: `${(d.total / max) * 100}%` }} /></span>
          <small>{d.label}</small>
        </li>
      ))}
    </ul>
  );
}
