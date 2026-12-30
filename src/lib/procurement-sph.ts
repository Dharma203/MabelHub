import type { Db } from "mongodb";

import { PROCUREMENT_COLLECTION, isSphReleased, sphItemInputs, type ItemInput, type SphDoc, type SphSourceItems } from "@/lib/procurement";
import { companyKeyFor } from "@/lib/purchase-letter";
import { QUOTATION_COLLECTION } from "@/lib/quotation-store";

export type SphRequest = SphSourceItems & {
  requestId: string;
  requestor?: string;
  pemohon?: string;
  klpd?: string;
  lokasi?: string;
  tanggalSubmit?: string;
  deadlineUsulan?: string;
  assignedTo?: { userId?: string; fullName?: string };
};

export type LoadedSph = { quotation: SphDoc; source: SphRequest | null };

export const instansiOf = (source: SphRequest | null | undefined) => source?.klpd || source?.pemohon || "";

/** SPH boleh digabung dalam satu proyek hanya bila instansi dan sales-nya sama; bendera boleh beda. */
export const sphGroupKey = (source: SphRequest | null | undefined) =>
  [instansiOf(source).trim().toLowerCase().replace(/\s+/g, " "), source?.assignedTo?.userId ?? ""].join("|");

/** Proyek yang memakai salah satu SPH. `sphNumber` adalah bentuk dokumen lama (satu SPH). */
export const projectsUsing = (numbers: string[]) => ({
  $or: [{ sphNumbers: { $in: numbers } }, { sphNumber: { $in: numbers } }],
});

/** SPH beserta request asalnya, mengikuti urutan `numbers`; nomor yang tidak ditemukan dilewati. */
export async function loadSph(db: Db, numbers: string[]): Promise<LoadedSph[]> {
  if (!numbers.length) return [];
  const quotations = await db.collection<SphDoc>(QUOTATION_COLLECTION).find({ number: { $in: numbers } }).toArray();
  const requests = await db
    .collection<SphRequest>("eproc_requests")
    .find({ requestId: { $in: quotations.map((q) => q.requestId) } })
    .toArray();
  return numbers.flatMap((number) => {
    const quotation = quotations.find((q) => q.number === number);
    return quotation ? [{ quotation, source: requests.find((r) => r.requestId === quotation.requestId) ?? null }] : [];
  });
}

/** Proyek boleh PR hanya bila semua SPH-nya ada dan sudah Released. */
export const allReleased = (numbers: string[], loaded: LoadedSph[]) =>
  numbers.length > 0 && loaded.length === numbers.length && loaded.every((s) => isSphReleased(s.quotation));

export const itemsOfSph = (loaded: LoadedSph[]): ItemInput[] =>
  loaded.flatMap(({ quotation, source }) =>
    sphItemInputs(quotation.perusahaan, source).map((item) => ({
      ...item,
      sphNumber: quotation.number,
      bendera: companyKeyFor(quotation.perusahaan),
    })),
  );

/** Proyek MPMS per request. Hanya kode, nama, dan status: daftar ini dibaca sales. */
export async function projectsByRequest(db: Db, requestIds: string[]) {
  const sph = await db
    .collection(QUOTATION_COLLECTION)
    .find({ requestId: { $in: requestIds } }, { projection: { _id: 0, number: 1, requestId: 1 } })
    .toArray();
  const projects = sph.length
    ? await db
        .collection(PROCUREMENT_COLLECTION)
        .find(projectsUsing(sph.map((s) => String(s.number))), { projection: { _id: 0, code: 1, judul: 1, status: 1, sphNumber: 1, sphNumbers: 1 } })
        .toArray()
    : [];
  const map = new Map<string, { code: string; nama: string; status: string }[]>();
  for (const s of sph) {
    const p = projects.find((x) => x.sphNumber === s.number || x.sphNumbers?.includes(s.number));
    const list = map.get(s.requestId) ?? [];
    if (!p || list.some((x) => x.code === p.code)) continue;
    map.set(s.requestId, [...list, { code: p.code, nama: p.judul, status: p.status }]);
  }
  return map;
}
