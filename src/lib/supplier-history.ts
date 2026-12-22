/**
 * Riwayat perubahan vendor: tiap versi menyimpan data lengkap vendor saat itu,
 * jadi detail versi lama bisa dilihat tanpa merekonstruksi dari diff.
 */
import type { Db } from "mongodb";

import type { SupplierFields, SupplierUserRef } from "./supplier";

export const SUPPLIER_HISTORY_COLLECTION = "supplier_history";

export type SupplierHistoryAction = "create" | "update" | "delete";

export type SupplierHistoryDoc = {
  supplierId: string;
  version: number;
  action: SupplierHistoryAction;
  /** Kunci field yang berubah; kosong untuk create/delete. */
  changed: (keyof SupplierFields)[];
  snapshot: SupplierFields;
  by: SupplierUserRef;
  at: Date;
};

export const SUPPLIER_FIELD_LABELS: Record<keyof SupplierFields, string> = {
  perusahaan: "Perusahaan",
  name: "Vendor",
  tahun: "Tahun",
  sumber: "Sumber Vendor",
  link_sumber: "Link Sumber",
  kategori: "Kategori",
  pic_name: "PIC",
  no_telepon: "No Telepon",
  alamat: "Alamat",
  is_top: "Sudah TOP",
  tahun_top: "Tahun TOP",
};

const FIELD_KEYS = Object.keys(SUPPLIER_FIELD_LABELS) as (keyof SupplierFields)[];

/** Field yang nilainya berbeda antara dua versi vendor. */
export function diffSupplier(before: Partial<SupplierFields>, after: SupplierFields): (keyof SupplierFields)[] {
  return FIELD_KEYS.filter((k) => (before[k] ?? null) !== (after[k] ?? null));
}

/** Ambil hanya field vendor dari dokumen DB (tanpa jejak audit). */
export function pickSupplierFields(doc: Partial<SupplierFields>): SupplierFields {
  return {
    perusahaan: doc.perusahaan ?? "",
    name: doc.name ?? "",
    tahun: doc.tahun ?? "",
    sumber: doc.sumber ?? null,
    link_sumber: doc.link_sumber ?? null,
    kategori: doc.kategori ?? null,
    pic_name: doc.pic_name ?? null,
    no_telepon: doc.no_telepon ?? null,
    alamat: doc.alamat ?? null,
    is_top: !!doc.is_top,
    tahun_top: doc.tahun_top ?? null,
  };
}

let indexed: Promise<unknown> | undefined;

/** Catat satu versi baru; nomor versi naik per vendor. Gagal mencatat tidak menggagalkan perubahan vendor. */
export async function recordSupplierHistory(
  db: Db,
  entry: Omit<SupplierHistoryDoc, "version" | "at">,
): Promise<void> {
  try {
    const col = db.collection<SupplierHistoryDoc>(SUPPLIER_HISTORY_COLLECTION);
    indexed ??= col.createIndex({ supplierId: 1, version: -1 }, { unique: true, name: "supplier_history_version" });
    await indexed;
    const last = await col.find({ supplierId: entry.supplierId }, { projection: { version: 1 } }).sort({ version: -1 }).limit(1).next();
    await col.insertOne({ ...entry, version: (last?.version ?? 0) + 1, at: new Date() });
  } catch {
    indexed = undefined;
  }
}
