/**
 * Aturan murni modul Admin Procurement (MPMS).
 *
 * Hak tulis per field:
 * - Referensi (nama, spesifikasi, qty, satuan, supplier, harga beli) milik Admin Spesialis.
 *   Tidak ada aksi di sini yang mengubahnya; Procurement hanya memvalidasi (`review`, `award`).
 * - Komersial (harga beli referensi Procurement, Deal Price ke supplier, biaya lain, kontrak, PR) milik Procurement.
 * - Harga khusus dan PR hanya bisa diajukan; keputusannya milik Leader (`applyDecision`).
 */
import type { ProjectDocumentation } from "@/lib/kontrak";
import { groupQuotationItems, type QuotationItem, QUOTATION_COMPANIES } from "@/lib/quotation";
import type { QuotationDoc } from "@/lib/quotation-store";
import type { SalesProposal } from "@/lib/sales-proposal";
import { formatRequestId } from "@/lib/request-id";
import { grossMarginPct } from "@/lib/sph/model";

export const PROCUREMENT_COLLECTION = "procurements";
export const PROCUREMENT_ROLES = ["SUPERADMIN", "ADMIN_PROCUREMENT"] as const;
export const PROCUREMENT_APPROVER_ROLES = ["SUPERADMIN", "LEADER_SPECIALIST"] as const;
export const ACTIVITY_LIMIT = 200;
export const MAX_ITEMS = 200;

export const NEGOTIATION_STATUSES = ["BELUM", "NEGOSIASI", "DEAL", "BATAL"] as const;
export type NegotiationStatus = (typeof NEGOTIATION_STATUSES)[number];
export const NEGOTIATION_LABELS: Record<NegotiationStatus, string> = {
  BELUM: "Belum Dinego",
  NEGOSIASI: "Negosiasi",
  DEAL: "Deal",
  BATAL: "Batal",
};

/** Nomor SPH terbit (`eproc_quotations`) ditambah persetujuan Leader yang dicatat MPMS. */
export type SphDoc = QuotationDoc & { persetujuanLeader?: { by: string; byId: string; at: Date } };

// PLACEHOLDER: validasi Admin Sales juga syarat Released, tetapi masih ditahan.
export const isSphReleased = (sph: Pick<SphDoc, "persetujuanLeader"> | null | undefined) => !!sph?.persetujuanLeader;

export type ReviewStatus = "VALID" | "PERLU_PERBAIKAN";
export const REVIEW_LABELS: Record<ReviewStatus, string> = {
  VALID: "Valid",
  PERLU_PERBAIKAN: "Perlu perbaikan",
};

export type RequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export const REQUEST_LABELS: Record<RequestStatus, string> = {
  PENDING: "Menunggu Leader",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};

export type PrStatus = "DRAFT" | "MENUNGGU_PERSETUJUAN" | "DISETUJUI" | "DITOLAK" | "DIBATALKAN";
export const PR_LABELS: Record<PrStatus, string> = {
  DRAFT: "Draf",
  MENUNGGU_PERSETUJUAN: "Menunggu Leader",
  DISETUJUI: "Disetujui",
  DITOLAK: "Ditolak",
  DIBATALKAN: "Dibatalkan",
};

export type Offer = { supplierId: string; supplierName: string; hargaBeli: number; catatan: string };

export type ProcurementItem = {
  itemId: string;
  /** SPH asal barang. */
  sphNumber?: string;
  /** Diambil dari request asal SPH. */
  linkInaproc?: string;
  /** Kunci perusahaan untuk kop RFQ/PO; awalnya mengikuti SPH, bisa diubah sebelum ada PO. */
  bendera?: string;
  /** Kapan user checkout di link InaProc, diisi manual (WIB, `YYYY-MM-DDTHH:mm`); kosong = belum. */
  waktuKlik?: string;
  // Referensi Admin Spesialis: hanya dibaca.
  nama: string;
  spesifikasi: string;
  qty: number;
  satuan: string;
  offers: Offer[];
  /** Harga satuan yang tercetak di SPH; tidak berubah. */
  hargaJual: number | null;
  // Validasi dan data komersial Procurement.
  awardedSupplierId: string | null;
  review: { status: ReviewStatus; komentar: string; by: string; at: Date } | null;
  /**
   * Deal Price: harga nego per satuan ke supplier. Nama field sengaja berbeda dari `dealPrice`
   * versi awal, yang berarti harga jual, supaya nilai lama tidak terbaca sebagai harga beli.
   */
  supplierDealPrice: number | null;
  /** Harga beli referensi yang diisi Procurement; bila kosong, tampilan memakai harga supplier terpilih. */
  hargaBeliReferensi: number | null;
  hargaKontrak: number | null;
};

export type PriceRequest = {
  requestId: string;
  itemId: string;
  hargaDiminta: number;
  alasan: string;
  status: RequestStatus;
  createdAt: Date;
  createdBy: string;
  decidedAt: Date | null;
  decidedBy: string | null;
  /** Pengajuan versi awal (tanpa tanda ini) berisi harga jual, jadi tidak bisa disetujui. */
  untuk?: "SUPPLIER";
  catatanKeputusan?: string;
};

export type PurchaseRequisition = {
  prNumber: string;
  status: PrStatus;
  items: {
    itemId: string;
    nama: string;
    qty: number;
    satuan: string;
    supplierName: string | null;
    estimasiHpp: number | null;
  }[];
  createdAt: Date;
  createdBy: string;
  submittedAt: Date | null;
  // Opsional hanya untuk PR yang dibuat sebelum field ini ada.
  alasan?: string;
  tanggalKebutuhan?: string;
  lokasiKirim?: string;
  decidedAt?: Date;
  decidedBy?: string;
  catatanKeputusan?: string;
};

export type HistoryKind =
  | "HARGA_BELI"
  | "HARGA_JUAL"
  | "TAKE_DOWN"
  | "TAYANG"
  | "STATUS"
  | "BIAYA_LAIN"
  | "DEAL_PRICE"
  | "COSTING"
  | "VALIDASI"
  | "HARGA_KHUSUS"
  | "KONTRAK"
  | "HARGA_KONTRAK"
  | "PR"
  | "PILIH_SUPPLIER"
  | "DOKUMEN"
  | "NAMA"
  | "SPH"
  | "KLIK"
  | "BENDERA";

export const HISTORY_LABELS: Record<HistoryKind, string> = {
  HARGA_BELI: "Harga beli",
  HARGA_JUAL: "Harga jual",
  TAKE_DOWN: "Take down",
  TAYANG: "Tayang kembali",
  STATUS: "Status negosiasi",
  BIAYA_LAIN: "Biaya lain",
  DEAL_PRICE: "Deal Price",
  COSTING: "Costing",
  VALIDASI: "Validasi referensi",
  HARGA_KHUSUS: "Harga khusus",
  KONTRAK: "Kontrak",
  HARGA_KONTRAK: "Harga kontrak",
  PR: "Purchase Requisition",
  PILIH_SUPPLIER: "Pilih supplier",
  DOKUMEN: "Dokumen kontrak",
  NAMA: "Nama proyek",
  SPH: "SPH ditambahkan",
  KLIK: "Timestamp Klik",
  BENDERA: "Bendera",
};

/** Jenis yang selalu tampil sebagai slot unggah di detail proyek; semuanya opsional. */
export const DOCUMENT_SLOTS = [
  "Tagihan Pembayaran",
  "Faktur Pajak",
  "Invoice",
  "BAST",
  "Jaminan Pelaksanaan",
  "Surat Jalan",
  "Kontrak",
  "Garansi Bank",
] as const;
export const DOCUMENT_KINDS = [...DOCUMENT_SLOTS, "Adendum", "Lainnya"] as const;
export const MAX_SCAN_BYTES = 2 * 1024 * 1024;

/** Jenis yang boleh punya banyak file; satu proyek bisa punya beberapa kontrak. */
export const MULTI_DOCUMENT_KINDS: readonly string[] = ["Kontrak", "Lainnya"];

/** Jenis lain hanya boleh satu dokumen. `docId` = dokumen yang sedang diubah. */
export const availableKinds = (docs: ReadonlyArray<{ docId: string; jenis: string }>, docId = "") =>
  DOCUMENT_KINDS.filter((kind) => MULTI_DOCUMENT_KINDS.includes(kind) || !docs.some((d) => d.jenis === kind && d.docId !== docId));

/** Kelengkapan 8 slot dokumen, dipisah antara file scan dan arsip dokumen fisik. */
export function documentRecap(docs: ReadonlyArray<{ jenis: string; file: unknown; dokumenFisik?: boolean }>) {
  const split = (has: (d: (typeof docs)[number]) => unknown) => {
    const done = DOCUMENT_SLOTS.filter((slot) => docs.some((d) => d.jenis === slot && has(d)));
    return { done, missing: DOCUMENT_SLOTS.filter((slot) => !done.includes(slot)) };
  };
  return [
    { label: "File scan", doneLabel: "Sudah diunggah", missingLabel: "Belum diunggah", ...split((d) => d.file) },
    { label: "Dokumen fisik", doneLabel: "Sudah diarsip", missingLabel: "Belum diarsip", ...split((d) => d.dokumenFisik) },
  ];
}

export type ScanFile = { key: string; name: string; contentType: string; size: number };

/** Dokumen kontrak proyek: file scan dan/atau keterangan arsip dokumen fisik. */
export type ContractDocument = {
  docId: string;
  jenis: (typeof DOCUMENT_KINDS)[number];
  nomor: string;
  /** Dokumen fisik sudah diarsipkan; keterangan arsip di bawahnya hanya terisi bila true. */
  dokumenFisik: boolean;
  tanggalDiterima: string;
  penanggungJawab: string;
  catatan: string;
  file: ScanFile | null;
  updatedAt: Date;
  updatedBy: string;
};

export type PriceHistory = {
  at: Date;
  by: string;
  itemName: string;
  kind: HistoryKind;
  from: number | string | null;
  to: number | string | null;
  note: string;
};

/** `sphNumbers` boleh kosong (kontrak tanpa SPH); kontrak lama belum punya `keterangan`. */
export type Contract = { kontrakId: string; nomor: string; tanggal: string; sphNumbers: string[]; keterangan?: string };

export type Procurement = {
  code: string;
  /** Nama proyek, diisi manual. */
  judul: string;
  instansi: string;
  /** Satu proyek dipegang satu sales; proyek lama belum menyimpannya. */
  sales?: { userId: string; name: string };
  sphNumbers: string[];
  projectDocumentations?: ProjectDocumentation[];
  status: NegotiationStatus;
  biayaLain: number;
  items: ProcurementItem[];
  requests: PriceRequest[];
  history: PriceHistory[];
  /** Satu proyek bisa punya banyak kontrak; satu SPH boleh ada di beberapa kontrak. */
  kontraks: Contract[];
  prs: PurchaseRequisition[];
  dokumen: ContractDocument[];
  /** Penjaga tulis bersamaan. */
  version: number;
  createdAt: Date;
  updatedAt: Date;
  updated_by: string;
};

/** Dokumen dari versi sebelumnya belum punya field komersial. */
export function normalizeProcurement(
  doc: Procurement & { sphNumber?: string | null; kontrak?: { nomor: string; tanggal: string } | null },
): Procurement {
  const { sphNumber, kontrak, ...rest } = doc;
  const sphNumbers = doc.sphNumbers ?? (sphNumber ? [sphNumber] : []);
  return {
    ...rest,
    sphNumbers,
    // Dokumen lama menyimpan satu `kontrak` untuk seluruh proyek.
    kontraks: doc.kontraks ?? (kontrak ? [{ ...kontrak, kontrakId: "lama", sphNumbers }] : []),
    prs: doc.prs ?? [],
    dokumen: doc.dokumen ?? [],
    requests: doc.requests ?? [],
    history: doc.history ?? [],
    items: (doc.items ?? []).map((item) => ({
      ...item,
      // Barang lama belum menyimpan asalnya; semuanya dari SPH pertama proyek.
      sphNumber: item.sphNumber ?? sphNumbers[0],
      offers: item.offers ?? [],
      awardedSupplierId: item.awardedSupplierId ?? null,
      review: item.review ?? null,
      supplierDealPrice: item.supplierDealPrice ?? null,
      hargaBeliReferensi: item.hargaBeliReferensi ?? null,
      hargaKontrak: item.hargaKontrak ?? null,
    })),
  };
}

/** Generik agar berlaku juga untuk bentuk JSON di klien (tanggal berupa string). */
export const activePr = <T extends { status: PrStatus }>(doc: { prs: T[] }): T | null =>
  doc.prs.find((p) => p.status !== "DIBATALKAN" && p.status !== "DITOLAK") ?? null;

export type Costing = {
  totalSph: number;
  /** Nilai jual barang yang sudah punya Deal Price: harga kontrak bila ada, selain itu harga SPH. */
  totalJual: number;
  totalDeal: number;
  biayaLain: number;
  margin: number;
  marginPct: number | null;
  /** Jumlah item yang belum punya Deal Price atau harga jual. */
  belumLengkap: number;
};

export const sellingPrice = (item: { hargaKontrak: number | null; hargaJual: number | null }) =>
  item.hargaKontrak ?? item.hargaJual;

export function computeCosting(doc: Pick<Procurement, "items" | "biayaLain">): Costing {
  let totalSph = 0;
  let totalJual = 0;
  let totalDeal = 0;
  let belumLengkap = 0;
  for (const item of doc.items) {
    totalSph += item.qty * (item.hargaJual ?? 0);
    const jual = sellingPrice(item);
    // Margin hanya dari item yang harga jual dan Deal Price-nya sama-sama ada.
    if (jual == null || item.supplierDealPrice == null) {
      belumLengkap += 1;
      continue;
    }
    totalJual += item.qty * jual;
    totalDeal += item.qty * item.supplierDealPrice;
  }
  return {
    totalSph,
    totalJual,
    totalDeal,
    biayaLain: doc.biayaLain,
    margin: totalJual - totalDeal - doc.biayaLain,
    marginPct: grossMarginPct(totalJual, totalDeal + doc.biayaLain),
    belumLengkap,
  };
}

/** PLACEHOLDER: batas margin belum diputuskan; kosong berarti tanpa peringatan. */
export function parseMinMargin(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw?.trim() && Number.isFinite(n) ? n : null;
}

export const isLowMargin = (marginPct: number | null, minMarginPct: number | null) =>
  marginPct !== null && minMarginPct !== null && marginPct < minMarginPct;

export type ItemInput = Pick<ProcurementItem, "nama" | "spesifikasi" | "qty" | "satuan" | "hargaJual" | "sphNumber" | "linkInaproc" | "bendera">;

export function newItem(itemId: string, input: ItemInput): ProcurementItem {
  return {
    ...input,
    itemId,
    offers: [],
    awardedSupplierId: null,
    review: null,
    supplierDealPrice: null,
    hargaBeliReferensi: null,
    hargaKontrak: null,
  };
}

const text = (value: unknown, max = 500) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** Dibandingkan ulang agar tanggal seperti 30 Februari ikut ditolak. */
function isDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function amount(value: unknown): number | null {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER ? Math.round(n) : null;
}

/** Menyalin baris SPH menjadi item referensi. */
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
    // Hanya http(s): nilai ini dirender sebagai tautan.
    ...(/^https?:\/\//i.test(text(raw.link, 2000)) ? { linkInaproc: text(raw.link, 2000) } : {}),
  };
}

/** Melengkapi link dan bendera barang yang dibuat sebelum keduanya disalin dari SPH asal. */
export function withSphDetails(doc: Procurement, sphItems: ItemInput[]): Procurement {
  return {
    ...doc,
    items: doc.items.map((item) => {
      const same = sphItems.filter((s) => s.sphNumber === item.sphNumber);
      return {
        ...item,
        linkInaproc: item.linkInaproc || same.find((s) => s.nama === item.nama)?.linkInaproc,
        bendera: item.bendera || same[0]?.bendera,
      };
    }),
  };
}

export type SphSourceItems = {
  items?: QuotationItem[];
  usulanSales?: Pick<SalesProposal, "perusahaan" | "items">;
};

/**
 * Barang yang tercetak di satu SPH. SPH Admin mengambilnya dari `items` request, sedangkan
 * SPH Usulan Sales (`sales:<perusahaan>`) dari `usulanSales`; opsi alternatif tidak ikut.
 */
export function sphItemInputs(
  perusahaan: string,
  source: SphSourceItems | null,
): (ItemInput & { hargaJual: number })[] {
  const proposal = source?.usulanSales;
  const lines = perusahaan.startsWith("sales:")
    ? (proposal && perusahaan === `sales:${proposal.perusahaan}` ? proposal.items : [])
        .filter((i) => i.opsi !== "alternatif")
        .map((i) => ({ nama: i.nama, spesifikasi: i.spesifikasi, qty: i.qty, satuan: i.uom, hargaJual: i.harga, link: i.link }))
    : (groupQuotationItems(source?.items ?? []).find((g) => g.key === perusahaan)?.lines ?? []).map((l) => ({
        nama: l.name,
        spesifikasi: l.spec,
        qty: l.qty,
        satuan: "",
        hargaJual: l.price,
        link: l.refLink,
      }));
  return lines.slice(0, MAX_ITEMS).flatMap((line) => {
    const item = parseItemInput(line);
    return item?.hargaJual ? [{ ...item, hargaJual: item.hargaJual }] : [];
  });
}

/** Alasan PR tidak boleh dibuat, atau null bila boleh. */
export function prBlocker(doc: Procurement, sphReleased: boolean): string | null {
  if (!doc.sphNumbers.length || !sphReleased) return "PR hanya bisa dibuat dari SPH berstatus Released";
  if (doc.status === "BATAL") return "Proyek berstatus Batal";
  if (doc.items.length === 0) return "Proyek belum punya barang";
  if (activePr(doc)) return "Proyek ini sudah punya PR aktif";
  return null;
}

/** Isian wajib PR: alasan pembelian, tanggal kebutuhan, dan lokasi kirim. */
export function parsePrInput(body: Record<string, unknown>) {
  const alasan = text(body.alasan, 1000);
  const tanggalKebutuhan = text(body.tanggalKebutuhan, 10);
  const lokasiKirim = text(body.lokasiKirim);
  if (!alasan || !isDate(tanggalKebutuhan) || !lokasiKirim) return null;
  return { alasan, tanggalKebutuhan, lokasiKirim };
}

export const PR_INPUT_ERROR = "Alasan pembelian, tanggal kebutuhan, dan lokasi kirim wajib diisi";

export type ActionContext = {
  by: string;
  now: Date;
  newId: () => string;
  /** Diisi server untuk `createPr`. */
  sphReleased?: boolean;
  prNumber?: string;
  /** Diisi server untuk `syncItems`. */
  sphItems?: ItemInput[];
  /** Diisi server untuk `addSph`, hanya bila SPH-nya boleh digabung. */
  addSph?: { number: string; items: ItemInput[] };
  /** Diisi server untuk `setBendera`: barang yang sudah masuk PO aktif. */
  orderedItemIds?: string[];
  /** File yang sudah diunggah server untuk `saveDokumen`; tidak pernah dibaca dari body. */
  file?: ScanFile;
};

export type ActionResult =
  | { ok: true; doc: Procurement }
  | { ok: false; status: 400 | 403 | 404 | 409; error: string };

const fail = (status: 400 | 403 | 404 | 409, error: string): ActionResult => ({ ok: false, status, error });

const REFERENCE_ACTIONS = ["addItem", "editItem", "setOffer", "setHargaJual"];

export function applyAction(source: Procurement, body: Record<string, unknown>, ctx: ActionContext): ActionResult {
  const doc = structuredClone(source);
  const action = text(body.action);
  const log = (entry: Omit<PriceHistory, "at" | "by">) => doc.history.push({ at: ctx.now, by: ctx.by, ...entry });
  const done = (): ActionResult => ({ ok: true, doc: { ...doc, updatedAt: ctx.now, updated_by: ctx.by } });

  if (REFERENCE_ACTIONS.includes(action)) {
    return fail(403, "Data referensi diisi Admin Spesialis; Procurement hanya memvalidasi");
  }
  if (action === "decideRequest") return fail(403, "Persetujuan harga khusus dilakukan Leader");

  if (action === "setStatus") {
    const status = NEGOTIATION_STATUSES.find((s) => s === body.status);
    if (!status) return fail(400, "Status negosiasi tidak dikenal");
    if (status === "DEAL" && (doc.items.length === 0 || computeCosting(doc).belumLengkap > 0)) {
      return fail(409, "Deal membutuhkan Deal Price pada semua barang");
    }
    if (status === "BATAL" && activePr(doc)) return fail(409, "Batalkan PR terlebih dahulu");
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

  if (action === "createPr") {
    const blocker = prBlocker(doc, ctx.sphReleased === true);
    if (blocker) return fail(409, blocker);
    const input = parsePrInput(body);
    if (!input) return fail(400, PR_INPUT_ERROR);
    if (!ctx.prNumber) return fail(400, "Nomor PR tidak tersedia");
    // PLACEHOLDER: Partial Release belum diputuskan, jadi PR selalu memuat semua barang.
    doc.prs.push({
      prNumber: ctx.prNumber,
      status: "DRAFT",
      items: doc.items.map((i) => ({
        itemId: i.itemId,
        nama: i.nama,
        qty: i.qty,
        satuan: i.satuan,
        supplierName: i.offers.find((o) => o.supplierId === i.awardedSupplierId)?.supplierName ?? null,
        estimasiHpp: i.supplierDealPrice,
      })),
      createdAt: ctx.now,
      createdBy: ctx.by,
      submittedAt: null,
      ...input,
    });
    log({ itemName: "-", kind: "PR", from: null, to: PR_LABELS.DRAFT, note: ctx.prNumber });
    return done();
  }

  if (action === "submitPr" || action === "cancelPr") {
    const pr = activePr(doc);
    if (!pr) return fail(404, "PR aktif tidak ditemukan");
    if (action === "submitPr" && pr.status !== "DRAFT") return fail(409, "PR sudah diajukan");
    if (pr.status === "DISETUJUI") return fail(409, "PR yang sudah disetujui tidak bisa dibatalkan");
    const next: PrStatus = action === "submitPr" ? "MENUNGGU_PERSETUJUAN" : "DIBATALKAN";
    log({ itemName: "-", kind: "PR", from: PR_LABELS[pr.status], to: PR_LABELS[next], note: pr.prNumber });
    pr.status = next;
    if (next === "MENUNGGU_PERSETUJUAN") pr.submittedAt = ctx.now;
    return done();
  }

  // Arsip dokumen tetap bisa dicatat pada proyek Batal.
  if (action === "setNama") {
    const nama = text(body.nama, 200);
    if (!nama) return fail(400, "Nama proyek wajib diisi");
    if (nama !== doc.judul) {
      log({ itemName: "-", kind: "NAMA", from: doc.judul, to: nama, note: "" });
      doc.judul = nama;
    }
    return { ok: true, doc };
  }

  if (action === "saveDokumen") {
    const docId = text(body.docId);
    const current = doc.dokumen.find((d) => d.docId === docId);
    if (docId && !current) return fail(404, "Dokumen tidak ditemukan");
    const jenis = DOCUMENT_KINDS.find((k) => k === body.jenis);
    if (!jenis) return fail(400, "Jenis dokumen tidak dikenal");
    if (jenis !== current?.jenis && !availableKinds(doc.dokumen, docId).includes(jenis)) {
      return fail(409, `Dokumen ${jenis} sudah ada`);
    }
    if (ctx.file && current?.file) return fail(409, "File sudah diunggah. Hapus dokumen untuk mengunggah ulang");
    const dokumenFisik = body.dokumenFisik === "ya";
    const arsip = (value: unknown, max: number) => (dokumenFisik ? text(value, max) : "");
    const tanggalDiterima = arsip(body.tanggalDiterima, 10);
    if (tanggalDiterima && !isDate(tanggalDiterima)) return fail(400, "Tanggal diterima tidak valid");
    const saved: ContractDocument = {
      docId: current?.docId ?? ctx.newId(),
      jenis,
      nomor: text(body.nomor, 100),
      dokumenFisik,
      tanggalDiterima,
      penanggungJawab: arsip(body.penanggungJawab, 100),
      catatan: text(body.catatan, 1000),
      file: ctx.file ?? current?.file ?? null,
      updatedAt: ctx.now,
      updatedBy: ctx.by,
    };
    if (!saved.file && !saved.dokumenFisik) return fail(400, "Unggah file scan atau pilih Ya pada dokumen fisik");
    doc.dokumen = current ? doc.dokumen.map((d) => (d === current ? saved : d)) : [...doc.dokumen, saved];
    log({ itemName: "-", kind: "DOKUMEN", from: current ? current.nomor || current.jenis : null, to: saved.nomor || saved.jenis, note: current ? "Diubah" : "Ditambahkan" });
    return done();
  }

  if (action === "deleteDokumen") {
    const current = doc.dokumen.find((d) => d.docId === body.docId);
    if (!current) return fail(404, "Dokumen tidak ditemukan");
    doc.dokumen = doc.dokumen.filter((d) => d !== current);
    log({ itemName: "-", kind: "DOKUMEN", from: current.nomor || current.jenis, to: null, note: "Dihapus" });
    return done();
  }

  if (doc.status === "BATAL") return fail(409, "Proyek Batal. Ubah status ke Negosiasi terlebih dahulu");

  if (action === "setBendera") {
    const item = doc.items.find((i) => i.itemId === body.itemId);
    if (!item) return fail(404, "Item tidak ditemukan");
    const company = QUOTATION_COMPANIES.find((c) => c.key === body.bendera);
    if (!company) return fail(400, "Bendera tidak dikenal");
    const alasan = text(body.alasan);
    if (!alasan) return fail(400, "Alasan wajib diisi");
    if (!ctx.orderedItemIds || ctx.orderedItemIds.includes(item.itemId)) {
      return fail(409, "Barang sudah masuk PO. Batalkan PO terlebih dahulu");
    }
    if (company.key !== item.bendera) {
      const from = QUOTATION_COMPANIES.find((c) => c.key === item.bendera)?.name ?? null;
      log({ itemName: item.nama, kind: "BENDERA", from, to: company.name, note: alasan });
      item.bendera = company.key;
    }
    return done();
  }

  if (action === "setKlik") {
    const item = doc.items.find((i) => i.itemId === body.itemId);
    if (!item) return fail(404, "Item tidak ditemukan");
    const waktu = text(body.waktuKlik, 16);
    if (waktu && !(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(waktu) && isDate(waktu.slice(0, 10)))) {
      return fail(400, "Timestamp Klik tidak valid");
    }
    if (waktu !== (item.waktuKlik ?? "")) {
      log({ itemName: item.nama, kind: "KLIK", from: item.waktuKlik?.replace("T", " ") ?? null, to: waktu.replace("T", " ") || null, note: "" });
      item.waktuKlik = waktu || undefined;
    }
    return done();
  }

  if (action === "review") {
    const item = doc.items.find((i) => i.itemId === body.itemId);
    if (!item) return fail(404, "Item tidak ditemukan");
    const status = (["VALID", "PERLU_PERBAIKAN"] as const).find((s) => s === body.status);
    const komentar = text(body.komentar, 1000);
    if (!status) return fail(400, "Hasil validasi tidak dikenal");
    if (status === "PERLU_PERBAIKAN" && !komentar) return fail(400, "Komentar wajib diisi");
    log({
      itemName: item.nama,
      kind: "VALIDASI",
      from: item.review ? REVIEW_LABELS[item.review.status] : null,
      to: REVIEW_LABELS[status],
      note: komentar,
    });
    item.review = { status, komentar, by: ctx.by, at: ctx.now };
    return done();
  }

  if (action === "syncItems") {
    if (doc.items.length > 0) return fail(409, "Proyek ini sudah punya barang");
    if (!ctx.sphItems?.length) return fail(409, "SPH ini tidak punya barang berharga yang bisa diambil");
    doc.items = ctx.sphItems.map((input) => newItem(ctx.newId(), input));
    return done();
  }

  if (action === "addSph") {
    if (doc.status === "DEAL") return fail(409, "Harga proyek sudah terkunci (Deal)");
    if (activePr(doc)) return fail(409, "Batalkan PR terlebih dahulu");
    if (doc.items.length === 0) return fail(409, "Ambil barang dari SPH dahulu");
    if (!ctx.addSph) return fail(409, "SPH ini tidak bisa digabung ke proyek");
    const { number, items } = ctx.addSph;
    if (!items.length) return fail(409, "SPH ini tidak punya barang berharga yang bisa diambil");
    if (doc.items.length + items.length > MAX_ITEMS) return fail(409, `Maksimal ${MAX_ITEMS} barang per proyek`);
    log({ itemName: "-", kind: "SPH", from: null, to: number, note: `${items.length} barang ditambahkan` });
    doc.sphNumbers.push(number);
    doc.items.push(...items.map((input) => newItem(ctx.newId(), input)));
    return done();
  }

  if (action === "removeSph") {
    if (doc.status === "DEAL") return fail(409, "Harga proyek sudah terkunci (Deal)");
    if (activePr(doc)) return fail(409, "Batalkan PR terlebih dahulu");
    const number = text(body.sphNumber, 200);
    if (!doc.sphNumbers.includes(number)) return fail(404, "SPH tidak ada di proyek ini");
    if (doc.sphNumbers.length === 1) return fail(409, "Proyek harus punya minimal satu SPH");
    const removed = new Set(doc.items.filter((i) => i.sphNumber === number).map((i) => i.itemId));
    log({ itemName: "-", kind: "SPH", from: number, to: null, note: `${removed.size} barang dilepas` });
    doc.sphNumbers = doc.sphNumbers.filter((n) => n !== number);
    doc.items = doc.items.filter((i) => !removed.has(i.itemId));
    doc.requests = doc.requests.filter((r) => !removed.has(r.itemId));
    // Kontraknya tetap ada, hanya tidak lagi merujuk SPH ini.
    for (const k of doc.kontraks) k.sphNumbers = k.sphNumbers.filter((n) => n !== number);
    return done();
  }

  // Kontrak tidak menunggu status Deal; hanya proyek Batal yang terkunci.
  if (action === "saveKontrak" || action === "deleteKontrak" || action === "setHargaKontrak") {
    if (action !== "setHargaKontrak") {
      const id = text(body.kontrakId, 100);
      const current = doc.kontraks.find((k) => k.kontrakId === id);
      if (id && !current) return fail(404, "Kontrak tidak ditemukan");
      if (action === "deleteKontrak") {
        if (!current) return fail(404, "Kontrak tidak ditemukan");
        doc.kontraks = doc.kontraks.filter((k) => k !== current);
        log({ itemName: "-", kind: "KONTRAK", from: current.nomor, to: null, note: "Dihapus" });
        return done();
      }
      const nomor = text(body.nomor, 100);
      const tanggal = text(body.tanggal, 10);
      if (!nomor) return fail(400, "Nomor kontrak wajib diisi");
      if (tanggal && !isDate(tanggal)) return fail(400, "Tanggal kontrak tidak valid");
      if (doc.kontraks.some((k) => k !== current && k.nomor.toLowerCase() === nomor.toLowerCase())) {
        return fail(409, "Nomor kontrak sudah ada di proyek ini");
      }
      // Form mengirim pilihan centang sebagai teks, satu nomor SPH per baris.
      const picked = text(body.sphNumbers, 5000).split("\n").filter(Boolean);
      const sphNumbers = doc.sphNumbers.filter((n) => picked.includes(n));
      if (sphNumbers.length !== new Set(picked).size) return fail(400, "Ada SPH yang bukan bagian proyek ini");
      const keterangan = text(body.keterangan, 1000);
      log({ itemName: "-", kind: "KONTRAK", from: current?.nomor ?? null, to: nomor, note: [tanggal, ...sphNumbers, keterangan].filter(Boolean).join(" · ") });
      if (current) Object.assign(current, { nomor, tanggal, sphNumbers, keterangan });
      else doc.kontraks.push({ kontrakId: ctx.newId(), nomor, tanggal, sphNumbers, keterangan });
      return done();
    }
    const item = doc.items.find((i) => i.itemId === body.itemId);
    if (!item) return fail(404, "Item tidak ditemukan");
    const value = amount(body.hargaKontrak);
    const alasan = text(body.alasan);
    if (!value) return fail(400, "Harga kontrak harus lebih dari 0");
    if (item.hargaKontrak !== null && !alasan) return fail(400, "Alasan perubahan harga wajib diisi");
    if (value !== item.hargaKontrak) {
      log({ itemName: item.nama, kind: "HARGA_KONTRAK", from: item.hargaKontrak, to: value, note: alasan });
      item.hargaKontrak = value;
    }
    return done();
  }

  if (action === "cancelRequest") {
    const request = doc.requests.find((r) => r.requestId === body.requestId);
    if (!request) return fail(404, "Pengajuan harga khusus tidak ditemukan");
    if (request.status !== "PENDING") return fail(409, "Pengajuan sudah diputuskan");
    request.status = "CANCELLED";
    const name = doc.items.find((i) => i.itemId === request.itemId)?.nama ?? "-";
    log({ itemName: name, kind: "HARGA_KHUSUS", from: request.hargaDiminta, to: REQUEST_LABELS.CANCELLED, note: "" });
    return done();
  }

  if (doc.status === "DEAL") return fail(409, "Harga terkunci. Ubah status ke Negosiasi terlebih dahulu");

  if (action === "setBiayaLain") {
    const value = amount(body.biayaLain);
    if (value === null) return fail(400, "Biaya lain harus angka 0 atau lebih");
    if (value !== doc.biayaLain) {
      const note = text(body.note);
      if (doc.biayaLain !== 0 && !note) return fail(400, "Alasan perubahan wajib diisi");
      log({ itemName: "-", kind: "BIAYA_LAIN", from: doc.biayaLain, to: value, note });
      doc.biayaLain = value;
    }
    return done();
  }

  const item = doc.items.find((i) => i.itemId === body.itemId);
  if (!item) return fail(404, "Item tidak ditemukan");

  if (action === "setDealPrice") {
    const value = amount(body.dealPrice);
    if (!value) return fail(400, "Deal Price harus lebih dari 0");
    if (value !== item.supplierDealPrice) {
      const note = text(body.note);
      // Isian pertama boleh tanpa alasan; perubahan harus bisa ditelusuri.
      if (item.supplierDealPrice !== null && !note) return fail(400, "Alasan perubahan wajib diisi");
      log({ itemName: item.nama, kind: "DEAL_PRICE", from: item.supplierDealPrice, to: value, note });
      item.supplierDealPrice = value;
    }
    return done();
  }

  if (action === "setHargaBeli") {
    const value = amount(body.hargaBeli);
    if (!value) return fail(400, "Harga beli referensi harus lebih dari 0");
    if (value !== item.hargaBeliReferensi) {
      const note = text(body.note);
      if (item.hargaBeliReferensi !== null && !note) return fail(400, "Alasan perubahan wajib diisi");
      log({ itemName: item.nama, kind: "HARGA_BELI", from: item.hargaBeliReferensi, to: value, note });
      item.hargaBeliReferensi = value;
    }
    return done();
  }

  if (action === "award") {
    const supplierId = body.supplierId === null ? null : text(body.supplierId, 64);
    if (supplierId !== null && !item.offers.some((o) => o.supplierId === supplierId)) {
      return fail(400, "Supplier tidak ada di data referensi");
    }
    if (supplierId !== item.awardedSupplierId) {
      const nameOf = (id: string | null) => item.offers.find((o) => o.supplierId === id)?.supplierName ?? null;
      log({ itemName: item.nama, kind: "PILIH_SUPPLIER", from: nameOf(item.awardedSupplierId), to: nameOf(supplierId), note: "" });
      item.awardedSupplierId = supplierId;
    }
    return done();
  }

  if (action === "addRequest") {
    const hargaDiminta = amount(body.hargaDiminta);
    const alasan = text(body.alasan);
    if (!hargaDiminta || !alasan) return fail(400, "Harga yang diminta dan alasan wajib diisi");
    if (doc.requests.some((r) => r.itemId === item.itemId && r.status === "PENDING")) {
      return fail(409, "Item ini masih punya pengajuan yang menunggu Leader");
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
      untuk: "SUPPLIER",
    });
    log({ itemName: item.nama, kind: "HARGA_KHUSUS", from: item.supplierDealPrice, to: hargaDiminta, note: alasan });
    return done();
  }

  return fail(400, "Aksi tidak dikenal");
}

/** Keputusan Leader atas harga khusus atau PR; tidak tersedia lewat `applyAction`. */
export function applyDecision(source: Procurement, body: Record<string, unknown>, ctx: ActionContext): ActionResult {
  const doc = structuredClone(source);
  const decision = (["APPROVED", "REJECTED"] as const).find((d) => d === body.decision);
  const note = text(body.note, 1000);
  if (!decision) return fail(400, "Keputusan tidak dikenal");
  if (decision === "REJECTED" && !note) return fail(400, "Alasan penolakan wajib diisi");
  if (doc.status === "BATAL") return fail(409, "Proyek berstatus Batal");
  const log = (entry: Omit<PriceHistory, "at" | "by">) => doc.history.push({ at: ctx.now, by: ctx.by, ...entry });
  const done = (): ActionResult => ({ ok: true, doc: { ...doc, updatedAt: ctx.now, updated_by: ctx.by } });

  if (body.type === "harga-khusus") {
    const request = doc.requests.find((r) => r.requestId === body.ref);
    const item = doc.items.find((i) => i.itemId === request?.itemId);
    if (!request || !item) return fail(404, "Pengajuan harga khusus tidak ditemukan");
    if (request.status !== "PENDING") return fail(409, "Pengajuan sudah diputuskan");
    if (request.untuk !== "SUPPLIER") return fail(409, "Pengajuan lama; minta Procurement mengajukan ulang");
    if (decision === "APPROVED") {
      if (doc.status === "DEAL") return fail(409, "Harga proyek sudah terkunci (Deal)");
      log({ itemName: item.nama, kind: "DEAL_PRICE", from: item.supplierDealPrice, to: request.hargaDiminta, note: "Harga khusus disetujui" });
      item.supplierDealPrice = request.hargaDiminta;
    }
    log({ itemName: item.nama, kind: "HARGA_KHUSUS", from: REQUEST_LABELS.PENDING, to: REQUEST_LABELS[decision], note });
    Object.assign(request, { status: decision, decidedAt: ctx.now, decidedBy: ctx.by, catatanKeputusan: note });
    return done();
  }

  if (body.type === "pr") {
    const pr = doc.prs.find((p) => p.prNumber === body.ref);
    if (!pr) return fail(404, "PR tidak ditemukan");
    if (pr.status !== "MENUNGGU_PERSETUJUAN") return fail(409, "PR tidak sedang menunggu persetujuan");
    const status: PrStatus = decision === "APPROVED" ? "DISETUJUI" : "DITOLAK";
    log({ itemName: "-", kind: "PR", from: PR_LABELS[pr.status], to: PR_LABELS[status], note: [pr.prNumber, note].filter(Boolean).join(" · ") });
    Object.assign(pr, { status, decidedAt: ctx.now, decidedBy: ctx.by, catatanKeputusan: note });
    return done();
  }

  return fail(400, "Jenis persetujuan tidak dikenal");
}

/** Hanya data yang dibutuhkan Leader untuk memutuskan, bukan seluruh proyek. */
export function approvalView(id: string, doc: Procurement) {
  const project = { procurementId: id, code: doc.code, instansi: doc.instansi, marginPct: computeCosting(doc).marginPct };
  return {
    khusus: doc.requests
      .filter((r) => r.untuk === "SUPPLIER" && r.status !== "CANCELLED")
      .map((r) => {
        const item = doc.items.find((i) => i.itemId === r.itemId);
        return {
          ...project,
          ref: r.requestId,
          status: r.status,
          barang: item?.nama ?? "-",
          qty: item?.qty ?? 0,
          satuan: item?.satuan ?? "",
          hargaSph: item?.hargaJual ?? null,
          dealPrice: item?.supplierDealPrice ?? null,
          hargaDiminta: r.hargaDiminta,
          alasan: r.alasan,
          diajukanOleh: r.createdBy,
          diajukanAt: r.createdAt,
          catatanKeputusan: r.catatanKeputusan ?? "",
        };
      }),
    pr: doc.prs
      .filter((p) => p.status !== "DRAFT" && p.status !== "DIBATALKAN")
      .map((p) => ({
        ...project,
        ref: p.prNumber,
        status: p.status,
        items: p.items,
        alasan: p.alasan ?? "",
        tanggalKebutuhan: p.tanggalKebutuhan ?? "",
        lokasiKirim: p.lokasiKirim ?? "",
        diajukanOleh: p.createdBy,
        diajukanAt: p.submittedAt ?? p.createdAt,
        catatanKeputusan: p.catatanKeputusan ?? "",
      })),
  };
}

const monthlyCode = (prefix: string, seq: number, date: Date) => {
  const wib = new Date(date.getTime() + 7 * 3_600_000).toISOString();
  return `${prefix}-${wib.slice(0, 4)}${wib.slice(5, 7)}-${String(seq).padStart(4, "0")}`;
};

/** `001-DPKD-291226-BEF`: no urut, instansi, tanggal ddmmyy (WIB), kode sales. Urutannya sengaja beda dari No. Request QMS. */
export function formatProjectCode(input: { seq: number; instansi: string; date: Date; sales: { fullName: string; salesCode?: string } }): string {
  const [no, sales, date, instansi] = formatRequestId({ seq: input.seq, sales: input.sales, date: input.date, pemohon: input.instansi }).split("-");
  return [no, instansi, date, sales].join("-");
}
export const formatPrNumber = (seq: number, date: Date) => monthlyCode("PR", seq, date);
