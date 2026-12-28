/** Antrean approval Leader: dibagi menurut kemajuan request, bukan status usulannya. */
export type ApprovalBucket = "menunggu" | "partial" | "selesai";

export type ApprovalQueueRow = {
  statusAkhir?: string | null;
  categoryStatuses?: Record<string, string> | null;
  items?: { statusBarangAdmin?: string }[];
};

const lower = (v: unknown) => String(v ?? "").trim().toLowerCase();

/**
 * selesai: status akhir RILIS SPH.
 * partial: status akhir PARTIAL SPH, atau sebagian barang sudah Done sementara barang lain (sekategori maupun
 * beda kategori) belum; barang Cancel diabaikan.
 * menunggu: semua kategori sudah Done (Cancel tidak menghalangi) dan belum diputus. Selain itu (belum ada yang selesai) null.
 */
export function approvalBucket(row: ApprovalQueueRow): ApprovalBucket | null {
  const final = lower(row.statusAkhir);
  if (final === "rilis sph") return "selesai";
  if (final === "partial sph") return "partial";
  const live = (row.items ?? []).map((it) => lower(it.statusBarangAdmin)).filter((st) => st !== "cancel");
  const hasPartialItem = live.some((st) => st === "done") && live.some((st) => st !== "done");
  const states = Object.values(row.categoryStatuses ?? {}).map(lower);
  const hasDone = states.includes("done");
  if (hasDone && !hasPartialItem && states.every((s) => s === "done" || s === "cancel")) return "menunggu";
  return hasDone || hasPartialItem ? "partial" : null;
}
