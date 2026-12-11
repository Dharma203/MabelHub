import type { Db } from "mongodb";

import { SUPPLIER_COLLECTION } from "./supplier";

declare global {
  var __mabel_supplier_indexes_promise: Promise<void> | undefined;
}

/**
 * Index idempoten dan di-cache global, pola yang sama dengan modul lain:
 * jangan `createIndex` tanpa guard di jalur request.
 */
export async function ensureSupplierIndexes(db: Db): Promise<void> {
  if (!global.__mabel_supplier_indexes_promise) {
    global.__mabel_supplier_indexes_promise = (async () => {
      const col = db.collection(SUPPLIER_COLLECTION);
      await col.createIndex(
        { perusahaan: 1, name: 1, tahun: 1 },
        { unique: true, name: "supplier_identity" },
      );
      await col.createIndex(
        { deleted_at: 1, created_at: -1 },
        { name: "supplier_list" },
      );
      await col.createIndex({ is_top: 1, tahun_top: -1 }, { name: "supplier_top" });
    })();
  }
  await global.__mabel_supplier_indexes_promise;
}
