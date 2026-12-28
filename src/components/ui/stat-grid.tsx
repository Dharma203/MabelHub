export type StatTone = "navy" | "amber" | "indigo" | "violet" | "slate" | "green" | "red";

export type StatItem = { label: string; value: React.ReactNode; hint: string; tone: StatTone; icon?: string };

const DEFAULT_ICON = "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm1 5v5.4l4 2.4-1 1.7-5-3V7h2Z";

/** Deretan kartu ringkasan angka (ikon, label, nilai, keterangan). */
export function StatGrid({ items, label }: { items: readonly StatItem[]; label: string }) {
  return (
    <section className="stats-grid six" aria-label={label}>
      {items.map((it) => (
        <article key={it.label} className="stat-card">
          <div className={`stat-icon ${it.tone}`}><svg viewBox="0 0 24 24"><path d={it.icon ?? DEFAULT_ICON} /></svg></div>
          <div><p>{it.label}</p><strong>{it.value}</strong><span className="trend neutral">{it.hint}</span></div>
        </article>
      ))}
    </section>
  );
}
