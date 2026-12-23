import { categoryLabel } from "@/lib/roles";
import { normalizeStatus } from "@/lib/e-procurement-status";

/** Vendor cadangan per barang; opsional, tapi bila ditambahkan wajib lengkap saat barang Done. */
export type AltVendor = {
  vendor?: string;
  hargaPenawaran?: number | string;
  realisasiPengajuan?: number | string;
};

/** Produk pengganti per barang: isian produk seperti Form Quotation plus isian Admin Specialist. */
export type AltProduct = {
  merek?: string;
  qty?: number | string;
  spesifikasi?: string;
  paguPerItem?: number | string;
  hargaTayang?: number | string;
  linkInaproc?: string;
  linkEcom?: string;
  tayangInaprocAdmin?: string;
  vendorAdminItem?: string;
  hargaPenawaran?: number | string;
  realisasiPengajuan?: number | string;
  vendorAlternatif?: AltVendor[];
  catatanAdminItem?: string;
  /** Dipilih Leader di tab Generate SPH: produk ini ikut tampil di surat penawaran. */
  tampilkanSph?: boolean;
};

export const MAX_ALT_PRODUCTS = 5;

/** Rapikan produk alternatif dari klien: maksimal 5, teks di-trim, angka valid atau kosong. */
export function cleanAltProducts(raw: unknown): AltProduct[] {
  const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
  const amount = (v: unknown) => (v === "" || v == null || !Number.isFinite(Number(v)) ? "" : Number(v));
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_ALT_PRODUCTS).map((a) => ({
    merek: text(a?.merek, 200),
    qty: amount(a?.qty),
    spesifikasi: text(a?.spesifikasi, 5000),
    paguPerItem: amount(a?.paguPerItem),
    hargaTayang: amount(a?.hargaTayang),
    linkInaproc: text(a?.linkInaproc, 2000),
    linkEcom: text(a?.linkEcom, 2000),
    tayangInaprocAdmin: ["Ya", "Tidak"].includes(text(a?.tayangInaprocAdmin, 10)) ? text(a?.tayangInaprocAdmin, 10) : "",
    vendorAdminItem: text(a?.vendorAdminItem, 200),
    hargaPenawaran: amount(a?.hargaPenawaran),
    realisasiPengajuan: amount(a?.realisasiPengajuan),
    vendorAlternatif: cleanAltVendors(a?.vendorAlternatif),
    catatanAdminItem: text(a?.catatanAdminItem, 2000),
    tampilkanSph: a?.tampilkanSph === true,
  }));
}

export const MAX_ALT_VENDORS = 5;

/** Rapikan vendor alternatif dari klien: maksimal 5, teks di-trim, angka valid atau kosong. */
export function cleanAltVendors(raw: unknown): AltVendor[] {
  const amount = (v: unknown) => (v === "" || v == null || !Number.isFinite(Number(v)) ? "" : Number(v));
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_ALT_VENDORS).map((a) => ({
    vendor: String(a?.vendor ?? "").trim().slice(0, 200),
    hargaPenawaran: amount(a?.hargaPenawaran),
    realisasiPengajuan: amount(a?.realisasiPengajuan),
  }));
}

/** Bentuk minimal satu request e-proc dari `/api/e-procurement/requests?paginated=1`. */
export type QmsRequestItem = {
  id?: string;
  merek?: string;
  kategori?: string;
  subKategori?: string;
  spesifikasi?: string;
  qty?: number | string;
  paguPerItem?: number | string;
  hargaTayang?: number | string;
  linkInaproc?: string;
  linkEcom?: string;
  /** Harga tayang & link versi Admin Spesialisasi; terpisah dari isian Sales di atas. */
  hargaTayangAdmin?: number | string;
  linkInaprocAdmin?: string;
  linkEcomAdmin?: string;
  spesifikasiAdmin?: string;
  merekAdmin?: string;
  realisasiPengajuan?: number | string;
  hargaPenawaran?: number | string;
  statusBarangAdmin?: string;
  statusApprovalItem?: string;
  tayangInaprocAdmin?: string;
  perusahaanAdminItem?: string;
  vendorAdminItem?: string;
  vendorAlternatif?: AltVendor[];
  produkAlternatif?: AltProduct[];
  catatanAdminItem?: string;
  tanggalProses?: string | null;
  tanggalDone?: string | null;
  /** Masukan Leader Specialist untuk barang ini; hanya diubah lewat halaman approval. */
  feedbackLeader?: string;
};

export type QmsRequest = {
  requestId: string;
  requestor?: string;
  pemohon?: string;
  lokasi?: string;
  segmen?: string;
  /** Bendera di form request = perusahaan semua barang. */
  bendera?: string;
  catatan?: string;
  deadlineUsulan?: string | null;
  tanggalSubmit?: string | null;
  items?: QmsRequestItem[];
  categoryStatuses?: Record<string, string>;
  /** Klaim kategori yang terlihat penampil; kosong = belum ada admin yang mengambil. */
  claims?: unknown[];
  /** Status request untuk penampil (ADMIN/SUPERADMIN: statusUsulan). */
  viewerStatus?: string | null;
  takenByAdminName?: string | null;
  takenAt?: string | null;
  draftingStartedAt?: string | null;
  updatedAt?: string | null;
  klpd?: string;
  perusahaan?: string;
  statusAkhir?: string;
  tanggalKontrak?: string;
  nominalKontrak?: number;
  tanggalPembayaran?: string;
  nominalPembayaran?: number;
};

export type TaskStatus = "Masuk" | "Drafting" | "Hold" | "Done" | "Cancel";
export type TaskPriority = "Normal" | "Urgent";

export type QmsTask = {
  /** Identitas unik task: nomor request + kategori. */
  key: string;
  requestNumber: string;
  requestDate: string | null;
  requestor: string;
  customer: string;
  klpd: string;
  location: string;
  segmen: string;
  category: string;
  categoryLabel: string;
  items: QmsRequestItem[];
  /** Seluruh item request (semua kategori), dibutuhkan saat menyimpan ke admin-response. */
  allItems: QmsRequestItem[];
  request: QmsRequest;
  totalItems: number;
  totalQty: number;
  priority: TaskPriority;
  assignedDate: string | null;
  startDate: string | null;
  deadline: string | null;
  status: TaskStatus;
  rawStatus: string;
  notes: string;
  pic: string;
  updatedAt: string | null;
};

/** Status per kategori di e-proc -> status task QMS. */
export function toTaskStatus(raw: unknown): TaskStatus {
  switch (normalizeStatus(raw)) {
    case "Drafting":
    case "Proses":
      return "Drafting";
    case "Hold":
      return "Hold";
    case "Done":
      return "Done";
    case "Cancel":
      return "Cancel";
    default:
      return "Masuk";
  }
}

/**
 * Task kembali ke Admin Specialist bila Leader memberi status akhir REVISI, atau menandai
 * minimal satu barang di kategori task ini dengan status approval Revisi (barang Cancel diabaikan).
 */
export const isRevisionTask = (t: { request: { statusAkhir?: string }; items?: ReadonlyArray<{ statusApprovalItem?: string; statusBarangAdmin?: string }> }) =>
  (t.request.statusAkhir ?? "").trim().toUpperCase() === "REVISI" ||
  (t.items ?? []).some((i) => i.statusApprovalItem === "Revisi" && (i.statusBarangAdmin ?? "").toLowerCase() !== "cancel");

/** Pending Tasks: Leader memberi status approval Hold pada minimal satu barang (barang Cancel diabaikan). */
export const isPendingTask = (t: { items?: ReadonlyArray<{ statusApprovalItem?: string; statusBarangAdmin?: string }> }) =>
  (t.items ?? []).some((i) => i.statusApprovalItem === "Hold" && (i.statusBarangAdmin ?? "").toLowerCase() !== "cancel");

/** Task yang tampil di halaman New Task (sudah diambil dan belum dibatalkan); dipakai juga untuk badge sidebar. */
export const isNewTask = (t: { status: TaskStatus }) => t.status !== "Masuk" && t.status !== "Cancel";

/** Ringkasan status approval barang: "Revisi" bila seragam, "Revisi (1) · Approve (2)" bila beragam, "-" bila belum ada. */
export function approvalSummary(items: ReadonlyArray<{ statusApprovalItem?: string }>): string {
  const counts = new Map<string, number>();
  for (const i of items) if (i.statusApprovalItem) counts.set(i.statusApprovalItem, (counts.get(i.statusApprovalItem) ?? 0) + 1);
  if (counts.size === 0) return "-";
  if (counts.size === 1) return [...counts.keys()][0];
  return [...counts].map(([s, n]) => `${s} (${n})`).join(" · ");
}

/** Status task: hasil per barang (Done/Cancel) mengalahkan status klaim kategori. */
export function taskStatusOf(items: QmsRequestItem[], rawCategoryStatus: unknown): TaskStatus {
  const states = items.map((i) => (i.statusBarangAdmin ?? "").toLowerCase());
  if (states.length > 0 && states.every((x) => x === "cancel")) return "Cancel";
  const live = states.filter((x) => x !== "cancel");
  if (live.length > 0 && live.every((x) => x === "done")) return "Done";
  return toTaskStatus(rawCategoryStatus);
}

export const taskKey = (requestNumber: string, category: string) => `${requestNumber}::${category}`;

const DAY_MS = 86_400_000;
const URGENT_WITHIN_DAYS = 3;

export function priorityOf(deadline: string | null, nowMs: number): TaskPriority {
  if (!deadline) return "Normal";
  const t = new Date(deadline).getTime();
  if (Number.isNaN(t)) return "Normal";
  return t - nowMs <= URGENT_WITHIN_DAYS * DAY_MS ? "Urgent" : "Normal";
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Satu request menjadi satu task per kategori; item tanpa kategori masuk "LAINNYA". */
export function deriveTasks(requests: QmsRequest[], nowMs: number): QmsTask[] {
  const tasks: QmsTask[] = [];
  for (const source of requests) {
    const withCompany = (it: QmsRequestItem): QmsRequestItem =>
      source.bendera && !it.perusahaanAdminItem ? { ...it, perusahaanAdminItem: source.bendera } : it;
    const req = { ...source, items: source.items?.map(withCompany) };
    const byCategory = new Map<string, QmsRequestItem[]>();
    for (const item of req.items ?? []) {
      const key = item.kategori?.trim() || "LAINNYA";
      byCategory.set(key, [...(byCategory.get(key) ?? []), item]);
    }
    for (const [category, items] of byCategory) {
      // Tanpa klaim, status kategori mengikuti status request (open/hold/cancel oleh ADMIN/SUPERADMIN
      // hanya mengubah statusUsulan, bukan klaim per kategori).
      const unclaimed = (req.claims?.length ?? 0) === 0;
      const rawStatus =
        unclaimed && req.viewerStatus ? req.viewerStatus : (req.categoryStatuses?.[category] ?? "Masuk");
      tasks.push({
        key: taskKey(req.requestId, category),
        requestNumber: req.requestId,
        requestDate: req.tanggalSubmit ?? null,
        requestor: req.requestor ?? "-",
        customer: req.pemohon ?? "-",
        klpd: req.klpd ?? "-",
        location: req.lokasi ?? "-",
        segmen: req.segmen ?? "-",
        category,
        categoryLabel: category === "LAINNYA" ? "Lainnya" : categoryLabel(category),
        items,
        allItems: req.items ?? [],
        request: req,
        totalItems: items.length,
        totalQty: items.reduce((sum, it) => sum + num(it.qty), 0),
        priority: priorityOf(req.deadlineUsulan ?? null, nowMs),
        assignedDate: req.tanggalSubmit ?? null,
        startDate: req.draftingStartedAt ?? items.find((i) => i.tanggalProses)?.tanggalProses ?? null,
        deadline: req.deadlineUsulan ?? null,
        status: taskStatusOf(items, rawStatus),
        rawStatus: String(normalizeStatus(rawStatus)),
        notes: req.catatan ?? "",
        pic: req.takenByAdminName ?? "-",
        updatedAt: req.updatedAt ?? null,
      });
    }
  }
  return tasks;
}

export type TaskCounts = Record<TaskStatus, number> & { total: number };

export function countByStatus(tasks: QmsTask[]): TaskCounts {
  const out: TaskCounts = {
    "Masuk": 0,
    "Drafting": 0,
    Hold: 0,
    Done: 0,
    Cancel: 0,
    total: tasks.length,
  };
  for (const t of tasks) out[t.status] += 1;
  return out;
}

/** Sisa waktu ke deadline: angka hari (negatif = lewat) atau null bila tak valid. */
export function daysLeft(deadline: string | null, nowMs: number): number | null {
  if (!deadline) return null;
  const t = new Date(deadline).getTime();
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - nowMs) / DAY_MS);
}

export function remainingLabel(deadline: string | null, nowMs: number): string {
  const d = daysLeft(deadline, nowMs);
  if (d === null) return "-";
  if (d < 0) return `Lewat ${-d} hari`;
  if (d === 0) return "Hari ini";
  return `${d} hari lagi`;
}

export const SLA_MS = DAY_MS;

/** Sisa waktu SLA 24 jam sejak task masuk. `overdue` bila sudah lewat; null bila tanggal tak valid. */
export function slaRemaining(assignedDate: string | null, nowMs: number): { overdue: boolean; label: string } | null {
  const start = assignedDate ? new Date(assignedDate).getTime() : NaN;
  if (Number.isNaN(start)) return null;
  const left = start + SLA_MS - nowMs;
  const s = Math.floor(Math.abs(left) / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const label = `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return left < 0 ? { overdue: true, label: `Overdue ${label}` } : { overdue: false, label };
}

const OPEN: readonly TaskStatus[] = ["Masuk", "Drafting", "Hold"];

export function isOpenTask(t: QmsTask): boolean {
  return OPEN.includes(t.status);
}

export function isOverdue(t: QmsTask, nowMs: number): boolean {
  const d = daysLeft(t.deadline, nowMs);
  return isOpenTask(t) && d !== null && d < 0;
}

export function isDueSoon(t: QmsTask, nowMs: number): boolean {
  const d = daysLeft(t.deadline, nowMs);
  return isOpenTask(t) && d !== null && d >= 0 && d <= URGENT_WITHIN_DAYS;
}

/** Persentase task selesai dari seluruh task yang tidak dibatalkan. */
export function completionRate(tasks: QmsTask[]): number {
  const live = tasks.filter((t) => t.status !== "Cancel");
  if (live.length === 0) return 0;
  return Math.round((live.filter((t) => t.status === "Done").length / live.length) * 100);
}

export const idr = (v: unknown) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(
    num(v),
  );

export type ItemEdit = Partial<
  Pick<
    QmsRequestItem,
    | "statusBarangAdmin"
    | "hargaTayang"
    | "perusahaanAdminItem"
    | "vendorAdminItem"
    | "vendorAlternatif"
    | "produkAlternatif"
    | "catatanAdminItem"
    | "spesifikasi"
    | "tayangInaprocAdmin"
    | "linkInaproc"
    | "linkEcom"
    | "hargaTayangAdmin"
    | "linkInaprocAdmin"
    | "linkEcomAdmin"
    | "spesifikasiAdmin"
    | "merekAdmin"
    | "realisasiPengajuan"
    | "hargaPenawaran"
  >
>;

/**
 * Body PUT /admin-response: semua item request dikirim (ADMIN/SUPERADMIN mengganti
 * seluruh daftar), dengan edit hanya pada item kategori task ini. Field kontrak ikut
 * dikirim apa adanya agar tidak terhapus.
 */
export function buildAdminResponseBody(task: QmsTask, edits: Record<string, ItemEdit>) {
  const r = task.request;
  const mine = new Set(task.items.map((i) => i.id));
  return {
    perusahaan: r.perusahaan ?? "",
    statusAkhir: r.statusAkhir ?? "",
    tanggalKontrak: r.tanggalKontrak ?? "",
    nominalKontrak: r.nominalKontrak ?? 0,
    tanggalPembayaran: r.tanggalPembayaran ?? "",
    nominalPembayaran: r.nominalPembayaran ?? 0,
    items: task.allItems.map((it) =>
      it.id && mine.has(it.id) && edits[it.id] ? { ...it, ...edits[it.id] } : it,
    ),
  };
}

const isDone = (status?: string) => status?.toLowerCase() === "done";

const altVendorGaps = (alts: AltVendor[] | undefined, suffix: string) =>
  (alts ?? []).flatMap((a, k) => [
    !String(a.vendor ?? "").trim() && `Vendor Alternatif ${k + 1}${suffix}`,
    !(num(a.hargaPenawaran) > 0) && `Harga Penawaran Alternatif ${k + 1}${suffix}`,
    !(num(a.realisasiPengajuan) > 0) && `Realisasi Alternatif ${k + 1}${suffix}`,
  ]);

/** Realisasi pengajuan sama persis dengan qty yang diajukan. */
export const realisasiMatchesQty = (it: { qty?: unknown; realisasiPengajuan?: unknown }) =>
  num(it.realisasiPengajuan) > 0 && num(it.realisasiPengajuan) === num(it.qty);

/**
 * Barang berstatus Done wajib lengkap di bagian Admin Spesialisasi (data Sales boleh kosong), kecuali catatan dan foto produk; status lain bebas. Null bila lengkap.
 * `fullRealisasi` (Admin Specialist): realisasi pengajuan juga harus sama dengan qty.
 */
export function doneError(it: Partial<QmsRequestItem>, fullRealisasi = false): string | null {
  const blank = (v: unknown) => !String(v ?? "").trim();
  const missing = [
    blank(it.perusahaanAdminItem) && "Perusahaan",
    blank(it.spesifikasiAdmin) && "Spesifikasi (Admin Spesialisasi)",
    !(num(it.hargaTayangAdmin) > 0) && "Harga Tayang (Admin Spesialisasi)",
    blank(it.linkInaprocAdmin) && "Link Inaproc (Admin Spesialisasi)",
    blank(it.linkEcomAdmin) && "Link E-Commerce (Admin Spesialisasi)",
    blank(it.tayangInaprocAdmin) && "Sudah Tayang di Inaproc",
    blank(it.vendorAdminItem) && "Vendor / Supplier",
    !(num(it.hargaPenawaran) > 0) && "Harga Penawaran",
    !(num(it.realisasiPengajuan) > 0) && "Realisasi Pengajuan",
    fullRealisasi && num(it.realisasiPengajuan) > 0 && !realisasiMatchesQty(it) && `Realisasi Pengajuan (harus sama dengan Qty ${num(it.qty)})`,
    ...altVendorGaps(it.vendorAlternatif, ""),
    ...(it.produkAlternatif ?? []).flatMap((p, k) => {
      const n = k + 1;
      return [
        blank(p.merek) && `Merek Produk Alternatif ${n}`,
        !(num(p.qty) > 0) && `Qty Produk Alternatif ${n}`,
        blank(p.spesifikasi) && `Spesifikasi Produk Alternatif ${n}`,
        !(num(p.hargaTayang) > 0) && `Harga Tayang Produk Alternatif ${n}`,
        blank(p.linkInaproc) && `Link Inaproc Produk Alternatif ${n}`,
        blank(p.linkEcom) && `Link E-Commerce Produk Alternatif ${n}`,
        blank(p.tayangInaprocAdmin) && `Sudah Tayang Produk Alternatif ${n}`,
        blank(p.vendorAdminItem) && `Vendor Produk Alternatif ${n}`,
        !(num(p.hargaPenawaran) > 0) && `Harga Penawaran Produk Alternatif ${n}`,
        !(num(p.realisasiPengajuan) > 0) && `Realisasi Produk Alternatif ${n}`,
        ...altVendorGaps(p.vendorAlternatif, ` Produk Alternatif ${n}`),
      ];
    }),
  ].filter(Boolean);
  return missing.length ? `Merek ${it.merek || it.subKategori || "produk"} perlu mengisi data ${missing.join(", ")}` : null;
}

/** Pesan galat (Indonesia) bila task belum layak disubmit; null bila lengkap. */
export function submitError(items: QmsRequestItem[], edits: Record<string, ItemEdit>): string | null {
  for (const it of items) {
    const e = { ...it, ...(it.id ? edits[it.id] : {}) };
    if (!isDone(e.statusBarangAdmin)) continue;
    const err = doneError(e, true);
    if (err) return err;
  }
  return null;
}

export const PENDING_REASONS = [
  "Incomplete Specification",
  "Missing Supporting Document",
  "Price Confirmation",
  "Supplier Confirmation",
  "Technical Clarification",
  "Other",
] as const;

const PENDING_PREFIX = "[Pending] ";

export const pendingNote = (reason: string, description: string) =>
  `${PENDING_PREFIX}${reason}${description.trim() ? ` - ${description.trim()}` : ""}`;

/** Alasan hold terakhir yang tersimpan di catatan item, atau "-". */
export function pendingReasonOf(items: QmsRequestItem[]): string {
  const note = items.map((i) => i.catatanAdminItem ?? "").find((n) => n.startsWith(PENDING_PREFIX));
  return note ? note.slice(PENDING_PREFIX.length) : "-";
}

/** Tanggal selesai task = tanggalDone terakhir dari item-itemnya. */
export function completedAtOf(items: QmsRequestItem[]): string | null {
  const times = items.map((i) => i.tanggalDone).filter((v): v is string => Boolean(v));
  return times.sort().at(-1) ?? null;
}

/** Opsi dropdown plus nilai tersimpan yang sudah tidak ada di daftar (agar tidak hilang diam-diam). */
export function withCurrentOption(options: readonly string[], current: string | undefined | null): string[] {
  const value = (current ?? "").trim();
  return value && !options.includes(value) ? [value, ...options] : [...options];
}

export type DoneTimelinessMonth = { key: string; label: string; onTime: number; late: number; veryLate: number };

const MONTH_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/**
 * Task Done per bulan selesai pada `year` (selalu 12 bulan, Jan–Des), dikelompokkan lama pengerjaan
 * (submit → selesai): <1 hari, 1 hari sampai <3 hari, ≥3 hari. Waktu selesai = tanggalDone item terakhir,
 * fallback updatedAt.
 */
export function doneTimelinessByMonth(tasks: QmsTask[], year: number): DoneTimelinessMonth[] {
  const DAY = 86_400_000;
  const months = MONTH_ID.map((label, i) => ({ key: `${year}-${i + 1}`, label, onTime: 0, late: 0, veryLate: 0 }));
  for (const t of tasks) {
    if (t.status !== "Done" || !t.assignedDate) continue;
    const doneMs = Math.max(
      -Infinity,
      ...t.items.map((i) => new Date(i.tanggalDone ?? "").getTime()).filter((n) => !Number.isNaN(n)),
    );
    const end = !Number.isFinite(doneMs) ? new Date(t.updatedAt ?? "").getTime() : doneMs;
    const start = new Date(t.assignedDate).getTime();
    if (Number.isNaN(end) || Number.isNaN(start) || new Date(end).getFullYear() !== year) continue;
    const m = months[new Date(end).getMonth()];
    const elapsed = end - start;
    if (elapsed < DAY) m.onTime++;
    else if (elapsed < 3 * DAY) m.late++;
    else m.veryLate++;
  }
  return months;
}
