/** Statistik kontrak dashboard procurement: per marketing (sales) dan per bendera. */
import { sellingPrice, type NegotiationStatus } from "@/lib/procurement";

type Person = { userId: string; name: string };

export type StatProject = {
  status: NegotiationStatus;
  kontraks: unknown[];
  instansi: string;
  sales?: Person;
  sphNumbers: string[];
  items: { qty: number; hargaKontrak: number | null; hargaJual: number | null }[];
};

export type StatSph = { number: string; company: string; sales: Person };

export type StatRow = { key: string; name: string; bendera: number; instansi: number; kontrak: number; pengadaan: number };

type Entry = { sales: Person; company: string; instansi: string; value: number };

const toRow = (key: string, name: string, entries: Entry[]): StatRow => ({
  key,
  name,
  bendera: new Set(entries.map((e) => e.company).filter(Boolean)).size,
  instansi: new Set(entries.map((e) => e.instansi).filter(Boolean)).size,
  kontrak: entries.length,
  pengadaan: entries.reduce((sum, e) => sum + e.value, 0),
});

const group = (entries: Entry[], keyOf: (e: Entry) => string) => {
  const map = new Map<string, Entry[]>();
  for (const e of entries) map.set(keyOf(e), [...(map.get(keyOf(e)) ?? []), e]);
  return map;
};

/** Satu proyek = satu kontrak bila sudah Deal atau nomor kontraknya terisi; proyek Batal tidak dihitung. */
export function contractStats(projects: StatProject[], sph: StatSph[], marketing: Person[]) {
  const sphByNumber = new Map(sph.map((s) => [s.number, s]));
  const entries: Entry[] = projects
    .filter((p) => p.status !== "BATAL" && (p.status === "DEAL" || p.kontraks.length > 0))
    .map((p) => {
      const source = sphByNumber.get(p.sphNumbers[0] ?? "");
      return {
        sales: (p.sales?.name ? p.sales : source?.sales) ?? { userId: "", name: "" },
        company: source?.company ?? "",
        instansi: p.instansi.trim().toLowerCase().replace(/\s+/g, " "),
        value: p.items.reduce((sum, i) => sum + i.qty * (sellingPrice(i) ?? 0), 0),
      };
    });

  const bySales = group(entries, (e) => e.sales.userId || e.sales.name);
  const idle = marketing.filter((m) => !bySales.has(m.userId) && !bySales.has(m.name));
  const nameOf = (key: string, list: Entry[]) => marketing.find((m) => m.userId === key)?.name || list[0].sales.name || "Tanpa marketing";

  return {
    total: toRow("total", "Total", entries),
    marketing: [...bySales].map(([key, list]) => toRow(key, nameOf(key, list), list)),
    idle: idle.map((m) => m.name).sort((a, b) => a.localeCompare(b, "id")),
    bendera: [...group(entries, (e) => e.company)].map(([key, list]) => toRow(key, key, list)),
  };
}

const decimal = (n: number, digits: number) => n.toLocaleString("id-ID", { maximumFractionDigits: digits });

export const shareOf = (value: number, total: number) => `${decimal(total > 0 ? (value / total) * 100 : 0, 1)}%`;
