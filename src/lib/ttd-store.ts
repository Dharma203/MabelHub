import { randomUUID } from "crypto";
import type { Db } from "mongodb";

import { TTD_COLLECTION } from "./ttd";

declare global {
  var __mabel_ttd_indexes_promise: Promise<void> | undefined;
}

/** Satu tanda tangan per pengguna per perusahaan; index idempoten dan di-cache global. */
export async function ensureTtdIndexes(db: Db): Promise<void> {
  if (!global.__mabel_ttd_indexes_promise) {
    global.__mabel_ttd_indexes_promise = db
      .collection(TTD_COLLECTION)
      .createIndex({ userId: 1, perusahaan: 1 }, { unique: true, name: "ttd_identity" })
      .then(() => undefined);
  }
  await global.__mabel_ttd_indexes_promise;
}

/** Key object TTD di storage (hanya server). */
export function newTtdKey(extension: string, now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `ttd/${now.getFullYear()}/${month}/${randomUUID()}.${extension}`;
}
