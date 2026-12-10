import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import clientPromise, { getDbName } from '@/lib/mongodb'
import { assertSuperadmin } from '@/lib/auth-server'
import {
  backupIdsOf,
  checkPics,
  ensureCategoryIndexes,
  parsegroup,
  toKey,
  type CategoryMappingDoc,
} from '@/lib/category-mapping'
import { categoryKeys } from '@/lib/categories'

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(req: Request, { params }: Ctx) {
  const gate = assertSuperadmin(req)
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status })
  }
  const { id } = await params
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 })
  }
  const _id = new ObjectId(id)

  try {
    const db = (await clientPromise).db(getDbName())
    await ensureCategoryIndexes(db)
    const col = db.collection<CategoryMappingDoc>('category_mappings')

    const current = await col.findOne({ _id })
    if (!current) {
      return NextResponse.json({ error: 'Pemetaan tidak ditemukan' }, { status: 404 })
    }

    const body = await req.json().catch(() => ({}))
    const $set: Partial<CategoryMappingDoc> = {}
    let group = current.group

    if (body.subKategori !== undefined) {
      const s = String(body.subKategori).trim()
      if (!s) {
        return NextResponse.json({ error: 'subKategori kosong' }, { status: 400 })
      }
      $set.subKategori = s
      $set.subKategoriKey = toKey(s)
    }
    if (body.group !== undefined) {
      const g = parsegroup(body.group, await categoryKeys(db))
      if (!g) {
        return NextResponse.json({ error: 'Group tidak valid' }, { status: 400 })
      }
      $set.group = g
      group = g
    }
    if (body.aktif !== undefined) $set.aktif = Boolean(body.aktif)

    const backupInput =
      body.picBackupIds !== undefined ? body.picBackupIds : body.picBackupId

    // PIC divalidasi ulang kalau group atau PIC berubah
    if (
      body.group !== undefined ||
      body.picUtamaId !== undefined ||
      backupInput !== undefined
    ) {
      const pics = await checkPics(
        db,
        group,
        body.picUtamaId !== undefined ? body.picUtamaId : current.picUtamaId,
        backupInput !== undefined ? backupInput : backupIdsOf(current),
      )
      if (!pics.ok) {
        return NextResponse.json({ error: pics.error }, { status: 400 })
      }
      $set.picUtamaId = pics.picUtamaId
      $set.picBackupId = pics.picBackupId
      $set.picBackupIds = pics.picBackupIds
    }

    if (Object.keys($set).length === 0) {
      return NextResponse.json({ error: 'Tidak ada field untuk diupdate' }, { status: 400 })
    }
    $set.updatedAt = new Date()

    const result = await col.findOneAndUpdate(
      { _id },
      { $set },
      { returnDocument: 'after' },
    )
    if (!result) {
      return NextResponse.json({ error: 'Pemetaan tidak ditemukan' }, { status: 404 })
    }
    return NextResponse.json({ data: { ...result, _id: String(result._id) } })
  } catch (e: any) {
    if (e?.code === 11000) {
      return NextResponse.json({ error: 'Sub-kategori sudah dipetakan' }, { status: 409 })
    }
    return NextResponse.json(
      { error: e?.message ?? 'Gagal update pemetaan' },
      { status: 500 },
    )
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const gate = assertSuperadmin(req)
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status })
  }
  const { id } = await params
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 })
  }
  try {
    const db = (await clientPromise).db(getDbName())
    await db
      .collection('category_mappings')
      .deleteOne({ _id: new ObjectId(id) })
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message ?? 'Gagal menghapus pemetaan' },
      { status: 500 },
    )
  }
}