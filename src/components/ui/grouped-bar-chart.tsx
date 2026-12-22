export type GroupedSeries = { key: string; label: string; color: string };

/** Batang berkelompok per kategori x; angka tertulis di atas batang, legenda di bawah. */
export function GroupedBarChart({
  data,
  series,
  label,
}: {
  data: ({ label: string } & Record<string, number | string>)[];
  series: GroupedSeries[];
  label: string;
}) {
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)));
  return (
    <figure className="grouped-bar" aria-label={label}>
      <div className="grouped-bar-plot">
        {data.map((d) => (
          <div key={d.label} className="grouped-bar-group">
            <div className="grouped-bar-bars">
              {series.map((s) => {
                const v = Number(d[s.key]) || 0;
                return (
                  <div key={s.key} className="grouped-bar-col" title={`${d.label} · ${s.label}: ${v}`}>
                    <strong>{v}</strong>
                    <span style={{ height: `${(v / max) * 100}%`, background: s.color }} />
                  </div>
                );
              })}
            </div>
            <small>{d.label}</small>
          </div>
        ))}
      </div>
      <figcaption className="grouped-bar-legend">
        {series.map((s) => (
          <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>
        ))}
      </figcaption>
    </figure>
  );
}
