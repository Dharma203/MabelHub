import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth-server'
import { verifySession } from '@/lib/jwt'
import { ORIGIN_COOKIE } from '@/lib/impersonation'

function readCookie(req: Request, name: string) {
  const match = (req.headers.get('cookie') || '').match(
    new RegExp(`(?:^|;\\s*)${name}=([^;]+)`),
  )
  return match?.[1] ? decodeURIComponent(match[1]) : ''
}

/** Akhiri "Login As": pulihkan sesi superadmin dari cookie asal. */
export async function POST(req: Request) {
  const current = getSession(req)
  if (!current) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  }
  if (!current.impersonatedBy) {
    return NextResponse.json(
      { error: 'Tidak sedang Login As' },
      { status: 409 },
    )
  }

  const origin = readCookie(req, ORIGIN_COOKIE)
  const original = origin ? verifySession(origin) : null

  // Hanya sesi superadmin asli (bukan hasil Login As) yang boleh dipulihkan.
  if (
    !original ||
    original.role !== 'SUPERADMIN' ||
    original.impersonatedBy ||
    original.userId !== current.impersonatedBy.userId
  ) {
    const failed = NextResponse.json(
      { error: 'Sesi superadmin berakhir, silakan login ulang' },
      { status: 401 },
    )
    failed.cookies.set('session', '', { path: '/', maxAge: 0 })
    failed.cookies.set(ORIGIN_COOKIE, '', { path: '/', maxAge: 0 })
    return failed
  }

  const res = NextResponse.json({ ok: true })
  res.cookies.set(ORIGIN_COOKIE, '', { path: '/', maxAge: 0 })
  res.cookies.set('session', origin, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  })
  return res
}
