import type { Db } from "mongodb";
import { toKey } from "@/lib/category-mapping";

export type RenameResult =
  | { ok: true; name: string; updatedRequests: number }
  | { ok: false; status: number; error: string };

/** Cocokkan nama tanpa peduli huruf besar dan jumlah spasi, sama dengan toKey. */
function nameRegex(key: string): string {
  const words = key.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return `^\\s*${words.join("\\s+")}\\s*$`;
}

/**
 * Ganti nama sub-kategori di pemetaan, daftar Parameter, dan barang request
 * E-Procurement. Barang request dicocokkan ke kategori lewat nama, jadi nama
 * lama yang tertinggal akan kehilangan kategorinya.
 */
export async function renameSubCategory(
  db: Db,
  from: string,
  to: string,
): Promise<RenameResult> {
  const oldKey = toKey(from);
  const name = to.trim().replace(/\s+/g, " ").toUpperCase();
  const newKey = toKey(name);
  if (!oldKey || !newKey || name.length > 100) {
    return { ok: false, status: 400, error: "Nama wajib diisi, maksimal 100 karakter" };
  }

  const mappings = db.collection("category_mappings");
  const parameters = db.collection<{ _id: string; sub_kategori?: string[] }>("Parameters");
  const listed = (await parameters.findOne({ _id: "global" }))?.sub_kategori ?? [];
  const mapping = await mappings.findOne({ subKategoriKey: oldKey });
  if (!mapping && !listed.some((v) => toKey(v) === oldKey)) {
    return { ok: false, status: 404, error: "Sub kategori tidak ditemukan" };
  }
  if (
    newKey !== oldKey &&
    ((await mappings.findOne({ subKategoriKey: newKey })) ||
      listed.some((v) => toKey(v) === newKey))
  ) {
    return { ok: false, status: 409, error: `Sub kategori "${name}" sudah ada` };
  }

  const now = new Date();
  const requests = db.collection("eproc_requests");
  const affected = await requests
    .find(
      { "items.subKategori": { $regex: nameRegex(oldKey), $options: "i" } },
      { projection: { requestId: 1, items: 1 } },
    )
    .toArray();
  for (const doc of affected) {
    // Hanya field nama yang ditulis, supaya perubahan lain pada barang tidak tertimpa.
    const set: Record<string, unknown> = { updatedAt: now };
    (doc.items as Array<{ subKategori?: string }>).forEach((item, i) => {
      if (toKey(item.subKategori ?? "") === oldKey) set[`items.${i}.subKategori`] = name;
    });
    await requests.updateOne({ requestId: doc.requestId }, { $set: set });
  }

  if (mapping) {
    await mappings.updateOne(
      { subKategoriKey: oldKey },
      { $set: { subKategori: name, subKategoriKey: newKey, updatedAt: now } },
    );
  }

  const next = listed.map((v) => (toKey(v) === oldKey ? name : v));
  if (!next.includes(name)) next.push(name);
  await parameters.updateOne(
    { _id: "global" },
    { $set: { sub_kategori: [...new Set(next)] } },
  );

  return { ok: true, name, updatedRequests: affected.length };
}
