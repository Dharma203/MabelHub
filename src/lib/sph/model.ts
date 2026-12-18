// src/lib/sph/model.ts
// DRAFT v0 untuk review: model data + state machine SPH (Modul 01-10 roadmap).
// Belum diimpor oleh modul mana pun, jadi tidak mengubah perilaku aplikasi.
// Angka bertanda "PLACEHOLDER" menunggu keputusan management sebelum Schema Freeze.
import type { Role, SpecialistCategory } from "@/lib/roles";
import { isOffDay, warnIfUncovered } from "@/lib/sph/holidays";

/* ========== Status ========== */

export const SPH_STATUSES = [
  "DRAFT", // Sales menyusun request
  "SUBMITTED", // dikirim ke Admin Sales, menunggu validasi
  "RETURNED", // dikembalikan ke Sales (data kurang)
  "IN_PROGRESS", // sudah divalidasi, task per kategori dikerjakan Specialist
  "PENDING_APPROVAL", // semua task SUBMITTED, menunggu keputusan Leader
  "SPH_RELEASED", // disetujui, PDF resmi terbit
  "REJECTED",
  "DEAL",
  "LOST",
] as const;
export type SphStatus = (typeof SPH_STATUSES)[number];

export const TASK_STATUSES = ["OPEN", "IN_PROGRESS", "SUBMITTED", "REVISION"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export type Actor = Role | "SYSTEM";

// Revisi Leader tidak punya status sendiri: request kembali ke IN_PROGRESS,
// hanya task yang dikembalikan berstatus REVISION, dan versi dinaikkan (sph_versions).
const SALES_SIDE: Actor[] = ["SALES", "LEADER_SALES", "LEADER_SPECIALIST", "ADMIN_SALES", "SUPERADMIN"];
const ADMIN_SALES: Actor[] = ["ADMIN_SALES", "SUPERADMIN"];
const APPROVER: Actor[] = ["LEADER_PROJECT", "SUPERADMIN"]; // PLACEHOLDER: ikut keputusan #5 (kewenangan Leader)

export const SPH_TRANSITIONS: Record<SphStatus, Partial<Record<SphStatus, readonly Actor[]>>> = {
  DRAFT: { SUBMITTED: SALES_SIDE },
  SUBMITTED: { RETURNED: ADMIN_SALES, IN_PROGRESS: ADMIN_SALES },
  RETURNED: { SUBMITTED: SALES_SIDE },
  IN_PROGRESS: { PENDING_APPROVAL: ["SYSTEM"] }, // otomatis saat semua task SUBMITTED
  PENDING_APPROVAL: { SPH_RELEASED: APPROVER, IN_PROGRESS: APPROVER, REJECTED: APPROVER },
  SPH_RELEASED: { DEAL: ADMIN_SALES, LOST: ADMIN_SALES },
  REJECTED: {},
  DEAL: {},
  LOST: {},
};

export function canTransition(from: SphStatus, to: SphStatus, actor: Actor): boolean {
  return SPH_TRANSITIONS[from][to]?.includes(actor) ?? false;
}

export const TASK_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  OPEN: ["IN_PROGRESS"],
  IN_PROGRESS: ["SUBMITTED"],
  SUBMITTED: ["REVISION"],
  REVISION: ["IN_PROGRESS"],
};

export function canTaskTransition(from: TaskStatus, to: TaskStatus): boolean {
  return TASK_TRANSITIONS[from].includes(to);
}

/* ========== Dokumen koleksi ========== */

export type SphCrmRef = {
  klpd: string;
  institusi: string;
  satuanKerja: string;
  visitId: string | null;
  salespersonId: string;
};

export type SphItem = {
  itemId: string; // unik di dalam satu request
  katalogProdukId: string | null;
  namaProduk: string;
  merek: string;
  subKategori: string; // nilai dropdown; grup ditentukan lewat category_mappings
  spesifikasi: string;
  qty: number;
  satuan: string;
  paguPerItem: number | null;
  hargaTayang: number | null;
  catatan: string;
};

// koleksi: sph_requests
export type SphRequest = {
  code: string; // mis. SPH-202612-0001
  status: SphStatus;
  currentVersion: number; // mulai 1
  crm: SphCrmRef;
  requestedById: string;
  deadlineUsulan: Date | null;
  catatanHeader: string;
  items: SphItem[];
  validation: { decision: "APPROVED" | "RETURNED"; byId: string; at: Date; note: string } | null;
  release: { byId: string; at: Date; partial: boolean } | null;
  lostReason: string | null; // wajib saat LOST
  createdAt: Date;
  updatedAt: Date;
};

export type ItemPricing = {
  itemId: string;
  supplierId: string | null;
  supplierCost: number | null; // HPP
  sellingPrice: number | null; // sebelum pajak
  specialPricing: boolean;
  discountPct: number; // 0-100
  validityDays: number | null; // masa berlaku penawaran
  stokStatus: "READY" | "INDENT" | "UNKNOWN";
  catatan: string;
};

// koleksi: sph_tasks (satu task per grup per request)
export type SphTask = {
  requestId: string;
  requestCode: string;
  group: SpecialistCategory;
  itemIds: string[];
  picId: string | null;
  backupPicId: string | null;
  status: TaskStatus;
  slaHours: number;
  slaDeadline: Date;
  escalatedAt: Date | null;
  pricing: ItemPricing[];
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type SphLine = SphItem & { group: SpecialistCategory; pricing: ItemPricing | null };

// koleksi: sph_versions (snapshot tiap versi, v1 -> v2 -> ...)
export type SphVersion = {
  requestId: string;
  version: number;
  reason: string; // "Versi awal" atau catatan revisi
  lines: SphLine[];
  pdfFile: string | null;
  decisions: Array<{
    action: "APPROVE" | "REVISION" | "REJECT";
    byId: string;
    at: Date;
    note: string;
    taskGroups: SpecialistCategory[]; // task yang dikembalikan (untuk REVISION)
  }>;
  createdAt: Date;
};

/* ========== Aturan hitung ========== */

// 8 parameter wajib pada dashboard Leader
export const LEADER_REVIEW_PARAMS = [
  "PRODUCT_SPEC",
  "QTY",
  "SUPPLIER_COST",
  "SELLING_PRICE",
  "GROSS_MARGIN",
  "SPECIAL_PRICING",
  "DISCOUNT",
  "QUOTATION_VALIDITY",
] as const;

// ASUMSI: margin dihitung terhadap harga jual (bukan markup atas HPP). Perlu disetujui.
export function grossMarginPct(sellingPrice: number | null, supplierCost: number | null): number | null {
  if (sellingPrice == null || supplierCost == null || sellingPrice <= 0) return null;
  return Math.round(((sellingPrice - supplierCost) / sellingPrice) * 10000) / 100;
}

// Konfigurasi pajak, jangan di-hardcode di renderer PDF: PPN 12% dengan DPP 11/12.
export const TAX = { ppnRate: 0.12, dppFactor: 11 / 12 } as const;

export function computeTax(subtotal: number, tax: { ppnRate: number; dppFactor: number } = TAX) {
  const dpp = Math.round(subtotal * tax.dppFactor);
  const ppn = Math.round(dpp * tax.ppnRate);
  return { subtotal, dpp, ppn, total: subtotal + ppn };
}

/* ========== SLA (jam kerja, WIB) ========== */

export const DEFAULT_TASK_SLA_HOURS = 8; // PLACEHOLDER: target total SPH <= 2 hari, matriks final menunggu keputusan #4
export const WORKDAY = { startHour: 8, endHour: 17, days: [1, 2, 3, 4, 5] } as const; // PLACEHOLDER; libur nasional dan cuti bersama: lihat holidays.ts

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WIB = 7 * HOUR;

// Menambah jam kerja ke tanggal mulai. Akhir pekan, libur nasional, dan cuti bersama
// (sesuai COMPANY_FOLLOWS_CUTI_BERSAMA) dilewati. Pengabaian hari libur bisa diganti lewat isOff.
export function addBusinessHours(
  start: Date,
  hours: number,
  w: { startHour: number; endHour: number; days: readonly number[] } = WORKDAY,
  isOff: (dateKey: string) => boolean = (k) => isOffDay(k),
): Date {
  let t = start.getTime() + WIB; // "waktu dinding" WIB, dibaca lewat getter UTC
  let remaining = hours * HOUR;
  while (remaining > 0) {
    const d = new Date(t);
    const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), w.startHour);
    const dayEnd = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), w.endHour);
    const dateKey = d.toISOString().slice(0, 10); // tanggal kalender WIB
    warnIfUncovered(dateKey);
    if (!w.days.includes(d.getUTCDay()) || isOff(dateKey) || t >= dayEnd) {
      t = dayStart + DAY;
      continue;
    }
    if (t < dayStart) t = dayStart;
    const available = dayEnd - t;
    if (remaining <= available) {
      t += remaining;
      remaining = 0;
    } else {
      remaining -= available;
      t = dayStart + DAY;
    }
  }
  return new Date(t - WIB);
}

/* ========== Index (dipakai skrip ensure-indexes nanti) ========== */

export const SPH_INDEXES = {
  sph_requests: [
    { key: { code: 1 }, unique: true },
    { key: { status: 1, updatedAt: -1 } },
    { key: { "crm.salespersonId": 1, createdAt: -1 } },
  ],
  sph_tasks: [
    { key: { requestId: 1, group: 1 }, unique: true },
    { key: { picId: 1, status: 1 } },
    { key: { status: 1, slaDeadline: 1 } },
  ],
  sph_versions: [{ key: { requestId: 1, version: 1 }, unique: true }],
} as const;