import { NextResponse } from 'next/server'
import clientPromise, { getDbName } from '@/lib/mongodb'
import { assertAdminOrSuperadmin, assertSuperadmin } from '@/lib/auth-server'
import {
  checkPics,
  ensureCategoryIndexes,
  parsegroup,
  toKey,
  type CategoryMappingDoc,
} from '@/lib/category-mapping'
import { categoryKeys } from '@/lib/categories'

export async function GET(req: Request) {
  const gate = assertAdminOrSuperadmin(req)
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status })
  }
  try {
    const db = (await clientPromise).db(getDbName())
    const rows = await db
      .collection<CategoryMappingDoc>('category_mappings')
      .find({})
      .sort({ group: 1, subKategori: 1 })
      .limit(1000)
      .toArray()
    return NextResponse.json({
      data: rows.map((d) => ({ ...d, _id: String(d._id) })),
    })
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message ?? 'Gagal mengambil pemetaan' },
      { status: 500 },
    )
  }
}

export async function POST(req: Request) {
  const gate = assertSuperadmin(req)
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status })
  }
  try {
    const db = (await clientPromise).db(getDbName())
    await ensureCategoryIndexes(db)

    const body = await req.json().catch(() => ({}))
    const subKategori = String(body?.subKategori ?? '').trim()
    const group = parsegroup(body?.group, await categoryKeys(db))
    if (!subKategori || !group) {
      return NextResponse.json(
        { error: 'Field wajib: subKategori, group (kategori yang terdaftar)' },
        { status: 400 },
      )
    }

    const pics = await checkPics(
      db,
      group,
      body?.picUtamaId,
      body?.picBackupIds ?? body?.picBackupId,
    )
    if (!pics.ok) {
      return NextResponse.json({ error: pics.error }, { status: 400 })
    }

    const now = new Date()
    const doc: CategoryMappingDoc = {
      subKategori,
      subKategoriKey: toKey(subKategori),
      group,
      picUtamaId: pics.picUtamaId,
      picBackupId: pics.picBackupId,
      picBackupIds: pics.picBackupIds,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    }
    const r = await db
      .collection<CategoryMappingDoc>('category_mappings')
      .insertOne(doc)

    return NextResponse.json(
      { data: { ...doc, _id: String(r.insertedId) } },
      { status: 201 },
    )
  } catch (e: any) {
    if (e?.code === 11000) {
      return NextResponse.json(
        { error: 'Sub-kategori sudah dipetakan' },
        { status: 409 },
      )
    }
    return NextResponse.json(
      { error: e?.message ?? 'gagal membuat pemetaan' },
      { status: 500 },
    )
  }
}
