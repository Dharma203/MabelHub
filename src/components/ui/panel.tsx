/** Panel putih berjudul; `kicker` adalah label kecil di atas judul. */
export function Panel({
  kicker,
  title,
  actions,
  children,
}: {
  kicker?: string;
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          {kicker && <p className="panel-kicker">{kicker}</p>}
          <h2>{title}</h2>
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function EmptyRow({ text }: { text: string }) {
  return <div className="empty-state">{text}</div>;
}
