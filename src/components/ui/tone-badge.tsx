export type BadgeTone = "todo" | "progress" | "processing" | "pending" | "completed" | "cancelled" | "urgent" | "normal";

/** Lencana status berwarna; pemetaan status domain ke `tone` dilakukan pemanggil. */
export function ToneBadge({ tone, children }: { tone: BadgeTone; children: React.ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
