import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import clientPromise, { getDbName } from '@/lib/mongodb'
import { assertSuperadmin } from '@/lib/auth-server'
import { signSession } from '@/lib/jwt'
import {
  IMPERSONATION_TTL_SECONDS,
  ORIGIN_COOKIE,
  isImpersonable,
  type ImpersonationCandidate,
} from '@/lib/impersonation'
import { isRole, type Role } from '@/lib/roles'

type UserDoc = {
  _id: ObjectId
  fullName: string
  username: string
  role: Role
  isActive?: boolean
}

const MAX_CANDIDATES = 500

function readCookie(req: Request, name: string) {
  const match = (req.headers.get('cookie') || '').match(
    new RegExp(`(?:^|;\\s*)${name}=([^;]+)`),
  )
  return match?.[1] ? decodeURIComponent(match[1]) : ''
}

/** Daftar akun yang bisa dimasuki superadmin (tanpa hash/email). */
export async function GET(req: Request) {
  const gate = assertSuperadmin(req)
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status })
  }

  try {
    const client = await clientPromise
    const db = client.db(getDbName())
    const users = await db
      .collection<UserDoc>('users')
      .find(
        { isActive: { $ne: false }, role: { $ne: 'SUPERADMIN' } },
        { projection: { fullName: 1, username: 1, role: 1 } },
      )
      .sort({ role: 1, fullName: 1 })
      .limit(MAX_CANDIDATES)
      .toArray()

    const data: ImpersonationCandidate[] = users
      .filter((u) => isRole(u.role))
      .map((u) => ({
        _id: String(u._id),
        fullName: u.fullName,
        username: u.username,
        role: u.role,
      }))
    return NextResponse.json({ data })
  } catch {
    return NextResponse.json(
      { error: 'Gagal memuat daftar akun' },
      { status: 500 },
    )
  }
}

/** Mulai "Login As": sesi diganti ke akun target, sesi superadmin disimpan di cookie asal. */
export async function POST(req: Request) {
  const gate = assertSuperadmin(req)
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status })
  }
  // Tidak boleh bersarang: superadmin asli saja yang punya sesi tanpa penanda ini.
  if (gate.session.impersonatedBy) {
    return NextResponse.json(
      { error: 'Kembali ke superadmin dahulu' },
      { status: 409 },
    )
  }

  try {
    const body = await req.json().catch(() => ({}))
    const userId = String(body?.userId ?? '')
    if (!ObjectId.isValid(userId)) {
      return NextResponse.json({ error: 'Akun tidak valid' }, { status: 400 })
    }

    const client = await clientPromise
    const db = client.db(getDbName())
    const target = await db
      .collection<UserDoc>('users')
      .findOne({ _id: new ObjectId(userId) })

    if (!target) {
      return NextResponse.json(
        { error: 'Akun tidak ditemukan' },
        { status: 404 },
      )
    }
    if (!isImpersonable(target)) {
      return NextResponse.json(
        { error: 'Akun ini tidak bisa dimasuki' },
        { status: 409 },
      )
    }

    const token = signSession(
      {
        userId: String(target._id),
        role: target.role,
        username: target.username,
        fullName: target.fullName,
        impersonatedBy: {
          userId: gate.session.userId,
          username: gate.session.username,
          fullName: gate.session.fullName,
        },
      },
      IMPERSONATION_TTL_SECONDS,
    )

    await db.collection('impersonation_logs').insertOne({
      adminId: gate.session.userId,
      adminUsername: gate.session.username,
      targetId: String(target._id),
      targetUsername: target.username,
      targetRole: target.role,
      startedAt: new Date(),
    })

    const res = NextResponse.json({
      ok: true,
      user: {
        _id: String(target._id),
        role: target.role,
        username: target.username,
        fullName: target.fullName,
      },
    })
    const cookie = {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: IMPERSONATION_TTL_SECONDS,
    }
    // Simpan token superadmin asli agar "Kembali" tidak butuh login ulang.
    res.cookies.set(ORIGIN_COOKIE, readCookie(req, 'session'), cookie)
    res.cookies.set('session', token, cookie)
    return res
  } catch {
    return NextResponse.json({ error: 'Login As gagal' }, { status: 500 })
  }
}
