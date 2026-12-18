/**
 * Siklus status request e-procurement: label, transisi yang sah, dan durasi
 * drafting. Murni (tanpa akses database) supaya route dan UI memakai aturan
 * yang sama dan bisa dites.
 *
 * Alur: Masuk (dibuat sales) -> Drafting (admin menekan Open) -> Hold/Cancel,
 * atau Done lewat status barang.
 */

export const EPROC_STATUSES = [
  "Masuk",
  "Drafting",
  "Done",
  "Cancel",
  "Hold",
] as const;
export type EProcStatus = (typeof EPROC_STATUSES)[number];

/** Status yang masih berjalan, yaitu isi antrean admin. */
export const ACTIVE_STATUSES: readonly EProcStatus[] = ["Masuk", "Drafting", "Hold"];

/** Status akhir: request keluar dari antrean kerja. */
export const CLOSED_STATUSES: readonly EProcStatus[] = ["Done", "Cancel"];

/** Status yang tampil di daftar /e-procurement-response, urut sesuai filter. */
export const LIST_STATUSES: readonly EProcStatus[] = [
  "Masuk",
  "Drafting",
  "Done",
  "Hold",
  "Cancel",
];

const BY_LOWER = new Map(EPROC_STATUSES.map((s) => [s.toLowerCase(), s]));

/**
 * Samakan penulisan status ("masuk", "DRAFTING" -> "Masuk", "Drafting").
 * Nilai lama/asing ("Proses") dibiarkan apa adanya agar data usang tetap
 * terbaca; dokumen tanpa status dianggap "Masuk" karena begitu dibuat.
 */
export function normalizeStatus(raw: unknown): EProcStatus | (string & {}) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return "Masuk";
  return BY_LOWER.get(value.toLowerCase()) ?? value;
}

export function isClosed(status: unknown): boolean {
  return CLOSED_STATUSES.includes(normalizeStatus(status) as EProcStatus);
}

export function isActive(status: unknown): boolean {
  return ACTIVE_STATUSES.includes(normalizeStatus(status) as EProcStatus);
}

const TONE: Record<EProcStatus, string> = {
  Masuk: "border-amber-200 bg-amber-50 text-amber-800",
  Drafting: "border-indigo-200 bg-indigo-50 text-indigo-800",
  Hold: "border-slate-300 bg-slate-100 text-slate-700",
  Done: "border-emerald-200 bg-emerald-50 text-emerald-800",
  Cancel: "border-rose-200 bg-rose-50 text-rose-700",
};

/** Kelas badge status; nilai tak dikenal memakai gaya netral. */
export function statusTone(status: unknown): string {
  const key = normalizeStatus(status) as string;
  if (key === "Proses") return TONE.Drafting;
  return TONE[key as EProcStatus] ?? "bg-slate-100 text-slate-700";
}

/** Kelas badge status barang (statusBarangAdmin); kosong atau tak dikenal = netral. */
export function itemStatusTone(value?: string): string {
  const key = (value || "").toLowerCase();
  if (key === "progress") return TONE.Drafting;
  if (key === "done") return TONE.Done;
  if (key === "hold") return TONE.Hold;
  if (key === "cancel") return TONE.Cancel;
  if (key === "partial") return "bg-violet-100 text-violet-700";
  return "bg-slate-100 text-slate-600";
}

/** Kelas badge status akhir, mengikuti urutan: rilis kontrak, barang terkirim, terbit BAST. */
export function finalStatusTone(value: string): string {
  const key = value.toLowerCase();
  if (key.includes("terbit bast")) return TONE.Done;
  if (key.includes("barang terkirim")) return TONE.Drafting;
  if (key.includes("rilis kontrak")) return TONE.Masuk;
  return "bg-slate-100 text-slate-700";
}

/**
 * Transisi yang diizinkan. Done/Cancel tidak bisa dibuka kembali.
 * "Proses" adalah status lama dari admin-response; diperlakukan seperti Drafting.
 */
const TRANSITIONS: Record<string, readonly string[]> = {
  Masuk: ["Drafting", "Cancel"],
  Drafting: ["Drafting", "Hold", "Done", "Cancel"],
  Proses: ["Drafting", "Hold", "Done", "Cancel"],
  Hold: ["Drafting", "Done", "Cancel"],
  Done: [],
  Cancel: [],
};

export function canTransition(from: unknown, to: unknown): boolean {
  const source = normalizeStatus(from) as string;
  const target = normalizeStatus(to) as string;
  return (TRANSITIONS[source] ?? []).includes(target);
}

/** Jam berjalan sejak request pertama kali dibuka; null bila belum pernah. */
export function elapsedHours(start: unknown, nowMs: number): number | null {
  if (!start) return null;
  const started =
    start instanceof Date
      ? start.getTime()
      : typeof start === "number"
        ? start
        : new Date(String(start)).getTime();
  if (!Number.isFinite(started) || !Number.isFinite(nowMs) || nowMs <= 0) return null;
  return Math.max(0, Math.floor((nowMs - started) / 3_600_000));
}

/** "27 jam" / "< 1 jam" untuk kolom dan halaman detail. */
export function formatElapsedHours(start: unknown, nowMs: number): string {
  const hours = elapsedHours(start, nowMs);
  if (hours === null) return "—";
  return hours < 1 ? "< 1 jam" : `${hours.toLocaleString("id-ID")} jam`;
}
