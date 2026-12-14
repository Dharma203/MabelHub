/**
 * Aturan murni modul Admin Procurement (MPMS): kebutuhan pengadaan, penawaran
 * supplier, harga beli/jual, negosiasi, request penyesuaian harga, dan riwayatnya.
 */
import { grossMarginPct } from "@/lib/sph/model";

export const PROCUREMENT_COLLECTION = "procurements";
export const PROCUREMENT_ROLES = ["SUPERADMIN", "ADMIN_PROCUREMENT"] as const;
export const PROCUREMENT_PAGE_SIZE = 25;
export const MAX_ITEMS = 200;

export const NEGOTIATION_STATUSES = ["BELUM", "NEGOSIASI", "DEAL", "BATAL"] as const;
export type NegotiationStatus = (typeof NEGOTIATION_STATUSES)[number];
export const NEGOTIATION_LABELS: Record<NegotiationStatus, string> = {
  BELUM: "Belum Dinego",
  NEGOSIASI: "Negosiasi",
  DEAL: "Deal",
  BATAL: "Batal",
};
export const NEGOTIATION_TONES: Record<NegotiationStatus, string> = {
  BELUM: "bg-slate-100 text-slate-700",
  NEGOSIASI: "bg-amber-50 text-amber-700",
  DEAL: "bg-emerald-50 text-emerald-700",
  BATAL: "bg-red-50 text-red-700",
};

export type Offer = { supplierId: string; supplierName: string; hargaBeli: number; catatan: string };

export type ProcurementItem = {
  itemId: string;
  nama: string;
  spesifikasi: string;
  qty: number;
  satuan: string;
  offers: Offer[];
  awardedSupplierId: string | null;
  hargaJual: number | null;
  /** false = harga di-take down; item tidak ikut dihitung. */
  tayang: boolean;
};

export type PriceRequest = {
  requestId: string;
  itemId: string;
  hargaDiminta: number;
  alasan: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: Date;
  createdBy: string;
  decidedAt: Date | null;
  decidedBy: string | null;
};

export type PriceHistory = {
  at: Date;
  by: string;
  itemName: string;
  kind: "HARGA_BELI" | "HARGA_JUAL" | "TAKE_DOWN" | "TAYANG" | "STATUS" | "BIAYA_LAIN";
  from: number | string | null;
  to: number | string | null;
  note: string;
};

export type Procurement = {
  code: string;
  judul: string;
  instansi: string;
  sphNumber: string | null;
  status: NegotiationStatus;
  biayaLain: number;
  items: ProcurementItem[];
  requests: PriceRequest[];
  history: PriceHistory[];
  /** Penjaga tulis bersamaan. */
  version: number;
  createdAt: Date;
  updatedAt: Date;
  updated_by: string;
};

export type Costing = {
  totalJual: number;
  totalBeli: number;
  biayaLain: number;
  margin: number;
  marginPct: number | null;
  /** Jumlah item tayang yang belum punya pemenang atau harga jual. */
  belumLengkap: number;
};

export function computeCosting(doc: Pick<Procurement, "items" | "biayaLain">): Costing {
  let totalJual = 0;
  let totalBeli = 0;
  let belumLengkap = 0;
  for (const item of doc.items) {
    if (!item.tayang) continue;
    const won = item.offers.find((o) => o.supplierId === item.awardedSupplierId);
    // Margin hanya dari item yang harga beli dan jualnya sama-sama ada.
    if (!won || item.hargaJual === null) {
      belumLengkap += 1;
      continue;
    }
    totalJual += item.qty * item.hargaJual;
    totalBeli += item.qty * won.hargaBeli;
  }
  const margin = totalJual - totalBeli - doc.biayaLain;
  return {
    totalJual,
    totalBeli,
    biayaLain: doc.biayaLain,
    margin,
    marginPct: grossMarginPct(totalJual, totalBeli + doc.biayaLain),
    belumLengkap,
  };
}

export type ItemInput = Pick<ProcurementItem, "nama" | "spesifikasi" | "qty" | "satuan" | "hargaJual">;

export function newItem(itemId: string, input: ItemInput): ProcurementItem {
  return { ...input, itemId, offers: [], awardedSupplierId: null, tayang: true };
}

const text = (value: unknown, max = 500) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function amount(value: unknown): number | null {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER ? Math.round(n) : null;
}

export function parseItemInput(raw: Record<string, unknown>): ItemInput | null {
  const nama = text(raw.nama, 200);
  const qty = Number(raw.qty);
  if (!nama || !Number.isFinite(qty) || qty <= 0) return null;
  return {
    nama,
    spesifikasi: text(raw.spesifikasi, 2000),
    qty,
    satuan: text(raw.satuan, 30) || "unit",
    hargaJual: amount(raw.hargaJual) || null,
  };
}

export type ActionContext = {
  by: string;
  now: Date;
  newId: () => string;
  /** Nama supplier hasil pencarian di server untuk aksi `setOffer`. */
  supplierName?: string;
};

export type ActionResult = { ok: true; doc: Procurement } | { ok: false; status: 400 | 404 | 409; error: string };

const fail = (status: 400 | 404 | 409, error: string): ActionResult => ({ ok: false, status, error });

export function applyAction(source: Procurement, body: Record<string, unknown>, ctx: ActionContext): ActionResult {
  const doc = structuredClone(source);
  const action = text(body.action);
  const log = (entry: Omit<PriceHistory, "at" | "by">) => doc.history.push({ at: ctx.now, by: ctx.by, ...entry });
  const done = (): ActionResult => ({ ok: true, doc: { ...doc, updatedAt: ctx.now, updated_by: ctx.by } });

  if (action === "setStatus") {
    const status = NEGOTIATION_STATUSES.find((s) => s === body.status);
    if (!status) return fail(400, "Status negosiasi tidak dikenal");
    if (status === "DEAL") {
      const { belumLengkap } = computeCosting(doc);
      if (belumLengkap > 0 || !doc.items.some((i) => i.tayang)) {
        return fail(409, "Deal membutuhkan pemenang supplier dan harga jual pada semua item tayang");
      }
    }
    if (status !== doc.status) {
      log({
        itemName: "-",
        kind: "STATUS",
        from: NEGOTIATION_LABELS[doc.status],
        to: NEGOTIATION_LABELS[status],
        note: text(body.note),
      });
      doc.status = status;
    }
    return done();
  }

  if (doc.status === "DEAL" || doc.status === "BATAL") {
    return fail(409, "Harga terkunci. Ubah status ke Negosiasi terlebih dahulu");
  }

  if (action === "setBiayaLain") {
    const value = amount(body.biayaLain);
    if (value === null) return fail(400, "Biaya lain harus angka 0 atau lebih");
    if (value !== doc.biayaLain) {
      log({ itemName: "-", kind: "BIAYA_LAIN", from: doc.biayaLain, to: value, note: "" });
      doc.biayaLain = value;
    }
    return done();
  }

  if (action === "addItem") {
    const input = parseItemInput(body);
    if (!input) return fail(400, "Nama barang dan jumlah wajib diisi");
    if (doc.items.length >= MAX_ITEMS) return fail(400, `Maksimal ${MAX_ITEMS} item`);
    doc.items.push(newItem(ctx.newId(), input));
    return done();
  }

  if (action === "decideRequest") {
    const request = doc.requests.find((r) => r.requestId === body.requestId);
    if (!request) return fail(404, "Request penyesuaian harga tidak ditemukan");
    if (request.status !== "PENDING") return fail(409, "Request sudah diputuskan");
    const target = doc.items.find((i) => i.itemId === request.itemId);
    if (!target) return fail(404, "Item tidak ditemukan");
    request.status = body.approve === true ? "APPROVED" : "REJECTED";
    request.decidedAt = ctx.now;
    request.decidedBy = ctx.by;
    if (request.status === "APPROVED") {
      log({
        itemName: target.nama,
        kind: "HARGA_JUAL",
        from: target.hargaJual,
        to: request.hargaDiminta,
        note: `Request disetujui: ${request.alasan}`,
      });
      target.hargaJual = request.hargaDiminta;
    }
    return done();
  }

  const item = doc.items.find((i) => i.itemId === body.itemId);
  if (!item) return fail(404, "Item tidak ditemukan");

  if (action === "setOffer") {
    const supplierId = text(body.supplierId, 64);
    const hargaBeli = amount(body.hargaBeli);
    if (!supplierId || !hargaBeli) return fail(400, "Supplier dan harga beli wajib diisi");
    const previous = item.offers.find((o) => o.supplierId === supplierId);
    const supplierName = previous?.supplierName ?? ctx.supplierName;
    if (!supplierName) return fail(404, "Supplier tidak ditemukan");
    const offer = { supplierId, supplierName, hargaBeli, catatan: text(body.catatan) };
    if (previous) item.offers[item.offers.indexOf(previous)] = offer;
    else item.offers.push(offer);
    if (previous?.hargaBeli !== hargaBeli) {
      log({ itemName: item.nama, kind: "HARGA_BELI", from: previous?.hargaBeli ?? null, to: hargaBeli, note: supplierName });
    }
    return done();
  }

  if (action === "award") {
    const supplierId = body.supplierId === null ? null : text(body.supplierId, 64);
    if (supplierId !== null && !item.offers.some((o) => o.supplierId === supplierId)) {
      return fail(400, "Supplier belum memberi penawaran untuk item ini");
    }
    item.awardedSupplierId = supplierId;
    return done();
  }

  if (action === "setHargaJual") {
    const value = amount(body.hargaJual);
    if (!value) return fail(400, "Harga jual harus lebih dari 0");
    if (value !== item.hargaJual) {
      log({ itemName: item.nama, kind: "HARGA_JUAL", from: item.hargaJual, to: value, note: text(body.note) });
      item.hargaJual = value;
    }
    return done();
  }

  if (action === "setTayang") {
    const tayang = body.tayang === true;
    if (tayang !== item.tayang) {
      log({ itemName: item.nama, kind: tayang ? "TAYANG" : "TAKE_DOWN", from: null, to: item.hargaJual, note: text(body.note) });
      item.tayang = tayang;
    }
    return done();
  }

  if (action === "addRequest") {
    const hargaDiminta = amount(body.hargaDiminta);
    const alasan = text(body.alasan);
    if (!hargaDiminta || !alasan) return fail(400, "Harga yang diminta dan alasan wajib diisi");
    if (doc.requests.some((r) => r.itemId === item.itemId && r.status === "PENDING")) {
      return fail(409, "Item ini masih punya request yang menunggu keputusan");
    }
    doc.requests.push({
      requestId: ctx.newId(),
      itemId: item.itemId,
      hargaDiminta,
      alasan,
      status: "PENDING",
      createdAt: ctx.now,
      createdBy: ctx.by,
      decidedAt: null,
      decidedBy: null,
    });
    return done();
  }

  return fail(400, "Aksi tidak dikenal");
}

/** `PGD-202612-0001`; bulan mengikuti waktu WIB. */
export function formatProcurementCode(seq: number, date: Date): string {
  const wib = new Date(date.getTime() + 7 * 3_600_000).toISOString();
  return `PGD-${wib.slice(0, 4)}${wib.slice(5, 7)}-${String(seq).padStart(4, "0")}`;
}
