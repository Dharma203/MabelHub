import { isClosed } from "@/lib/e-procurement-status";
import { CATEGORY_LABELS, SPECIALIST_CATEGORIES } from "@/lib/roles";

/** Kategori diurutkan sesuai daftar baku; kode asing ditaruh paling akhir. */
export function orderedCategories(categoryStatuses: Record<string, string>): string[] {
  const rank = (group: string) => {
    const index = (SPECIALIST_CATEGORIES as readonly string[]).indexOf(group);
    return index === -1 ? SPECIALIST_CATEGORIES.length : index;
  };
  return Object.keys(categoryStatuses).sort((a, b) => rank(a) - rank(b));
}

/** Label kategori; kode yang tidak dikenal ditampilkan apa adanya. */
export function categoryLabel(group: string): string {
  const labels: Record<string, string> = CATEGORY_LABELS;
  return labels[group] ?? group;
}

/** Progres request: kategori Done/Cancel dihitung selesai. */
export function categoryProgress(categoryStatuses: Record<string, string>) {
  const total = Object.keys(categoryStatuses).length;
  const closed = Object.values(categoryStatuses).filter((s) => isClosed(s)).length;
  return {
    total,
    closed,
    percent: total === 0 ? 0 : Math.round((closed / total) * 100),
  };
}
