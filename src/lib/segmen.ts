/**
 * "RING 1::Meubelair" -> "Meubelair · RING 1".
 * Dipakai tabel agar segmen terbaca tanpa prefix ring mentah.
 */
export function formatSegmen(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "-";
  const [ring, segmen] = raw.split("::");
  if (!segmen) return raw;
  return `${segmen.trim()} · ${ring.trim()}`;
}
