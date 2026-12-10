import { ObjectId, type Db } from 'mongodb'
import {
  backupFamily,
  SPECIALIST_CATEGORIES,
  type SpecialistCategory,
} from '@/lib/roles'

export type CategoryMappingDoc = {
  subKategori: string
  subKategoriKey: string
  group: SpecialistCategory
  picUtamaId: string | null
  picBackupId: string | null
  aktif: boolean
  createdAt: Date
  updatedAt: Date
}

export const toKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

export function parsegroup(v: unknown): SpecialistCategory | null {
  const g = String(v ?? '')
    .toUpperCase()
    .trim()
  return (SPECIALIST_CATEGORIES as readonly string[]).includes(g)
    ? (g as SpecialistCategory)
    : null
}

let indexReady: Promise<unknown> | undefined
export function ensureCategoryIndexes(db: Db) {
  indexReady ??= db
    .collection('category_mappings')
    .createIndex({ subKategoriKey: 1 }, { unique: true })
  return indexReady
}

/** Tambahkan `kategori` (group pemetaan) ke tiap item untuk ditampilkan. */
export async function withKategori<T extends { subKategori?: string }>(
  db: Db,
  items: T[],
): Promise<Array<T & { kategori: string }>> {
  const keys = [...new Set(items.map((it) => toKey(it.subKategori ?? "")).filter(Boolean))]
  const map = new Map<string, string>()
  if (keys.length > 0) {
    const docs = await db
      .collection<CategoryMappingDoc>('category_mappings')
      .find(
        { subKategoriKey: { $in: keys }, aktif: true },
        { projection: { _id: 0, subKategoriKey: 1, group: 1 } },
      )
      .toArray()
    for (const d of docs) map.set(d.subKategoriKey, d.group)
  }
  return items.map((it) => ({
    ...it,
    kategori: map.get(toKey(it.subKategori ?? "")) ?? "",
  }))
}

// dipakai modul auto-split SPH nanti: sub-kategori -> group + pic
export function findMapping(db: Db, subKategori: string) {
  return db
    .collection<CategoryMappingDoc>('category_mappings')
    .findOne({ subKategoriKey: toKey(subKategori), aktif: true })
}

type PicResult =
  | { ok: true; picUtamaId: string | null; picBackupId: string | null }
  | { ok: false; error: string }

// pic harus admin specialist aktif yang memegang group tersebut
export async function checkPics(
  db: Db,
  group: SpecialistCategory,
  utama: unknown,
  backup: unknown,
): Promise<PicResult> {
  const entries: Array<[string, unknown]> = [
    ['PIC utama', utama],
    ['PIC backup', backup],
  ]
  const out: Array<string | null> = []

  for (const [label, raw] of entries) {
    const id = raw == null || raw === '' ? null : String(raw)
    if (id === null) {
      out.push(null)
      continue
    }
    if (!ObjectId.isValid(id))
      return { ok: false, error: `${label} tidak valid` }

    const u = await db
      .collection('users')
      .findOne(
        { _id: new ObjectId(id) },
        { projection: { role: 1, isActive: 1, specialistCategories: 1 } },
      )
    const allowed = label === 'PIC backup' ? backupFamily(group) : [group]
    const cats: string[] = u?.specialistCategories ?? []
    if (
      !u ||
      u.isActive === false ||
      u.role !== 'ADMIN_SPECIALIST' ||
      !cats.some((c) => allowed.includes(c as SpecialistCategory))
    ) {
      const scope =
        allowed.length > 1 ? `salah satu dari ${allowed.join(', ')}` : group
      return {
        ok: false,
        error: `${label} harus Admin Specialist aktif untuk grup ${scope}`,
      }
    }
    out.push(id)
  }

  if (out[0] && out[0] === out[1]) {
    return {
      ok: false,
      error: 'PIC utama dan backup tidak boleh orang yang sama',
    }
  }
  return { ok: true, picUtamaId: out[0], picBackupId: out[1] }
}
