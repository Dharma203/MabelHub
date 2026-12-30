import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { jwtVerify } from 'jose'

import { leaderSalesMayCall } from '@/lib/leader-sales'
import { postLoginPath } from '@/lib/login-redirect'
import { canAccessPage } from '@/lib/page-access'

// /api/sph-download: tautan PDF SPH di email, keabsahannya dicek lewat tanda tangan di route-nya.
const PUBLIC_PATHS = ['/', '/api/auth/login', '/api/sph-download']

// Pola untuk mencocokkan file statis di folder public (gambar, ikon, dokumen, dll.)
const PUBLIC_FILE_PATTERN = /\.(?:png|jpg|jpeg|gif|svg|webp|ico|xlsx|xls|csv)$/i

const NEW_ROLES = new Set([
  'LEADER_PROJECT',
  'ADMIN_SPECIALIST',
  'ADMIN_PROCUREMENT',
  'ADMIN_PURCHASING',
  'PURCHASING',
])

// Tambahkan prefix API modul baru di sini saat modulnya selesai dibangun
const NEW_ROLE_API_ALLOW = ['/api/auth/', '/api/notifications']

// Antrean e-procurement dikerjakan ADMIN_SPECIALIST; parameter dan supplier dibaca halaman Admin.
// Tulis tetap dibatasi di route (assertSuperadmin), jadi prefix tidak perlu per method.
const SPECIALIST_API_ALLOW = [
  '/api/e-procurement',
  '/api/uploads/e-procurement',
  '/api/parameters',
  '/api/supplier',
  '/api/katalog-produk',
]

// /api/supplier: hanya dibaca; tulis dibatasi assertSuperadmin di route.
const PROCUREMENT_API_ALLOW = ['/api/mpms', '/api/supplier', '/api/uploads/e-procurement/local']

function isPathUnder(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

// Ekstensi file tidak boleh membuat API atau foto unggahan e-procurement jadi publik.
function isPublicFile(pathname: string) {
  return (
    PUBLIC_FILE_PATTERN.test(pathname) &&
    !pathname.startsWith('/api/') &&
    !pathname.startsWith('/uploads/e-procurement/')
  )
}

async function readSession(
  token: string | undefined,
): Promise<{ role?: string } | null> {
  const secret = process.env.JWT_SECRET
  if (!token || !secret) return null
  try {
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(secret),
      { algorithms: ['HS256'] },
    )
    return { role: typeof payload.role === 'string' ? payload.role : undefined }
  } catch {
    return null
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  // allow public assets & login
  if (
    PUBLIC_PATHS.includes(pathname) ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    isPublicFile(pathname)
  ) {
    return NextResponse.next()
  }

  // allow auth endpoints
  if (pathname.startsWith('/api/auth/')) return NextResponse.next()

  const session = await readSession(req.cookies.get('session')?.value)

  // protect all app pages + api
  if (!session) {
    // API: balas 401 JSON, bukan redirect, supaya frontend tidak menerima HTML
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const url = req.nextUrl.clone()
    url.pathname = '/'
    url.search = ''
    // Halaman tujuan dibuka kembali setelah login (mis. tautan dari email).
    url.searchParams.set('next', pathname + req.nextUrl.search)
    return NextResponse.redirect(url)
  }

  // Halaman di luar jatah role dialihkan sebelum dikirim, supaya tidak sempat tampil.
  if (!pathname.startsWith('/api/') && !canAccessPage(session.role, pathname)) {
    const url = req.nextUrl.clone()
    url.pathname = isPathUnder(pathname, '/qms') ? '/qms' : postLoginPath(session.role)
    url.search = ''
    return NextResponse.redirect(url)
  }

  // role baru: hanya boleh API tertentu sampai modulnya dibangun
  if (
    pathname.startsWith('/api/') &&
    session.role &&
    NEW_ROLES.has(session.role) &&
    !NEW_ROLE_API_ALLOW.some((p) => pathname.startsWith(p)) &&
    !(
      session.role === 'ADMIN_SPECIALIST' &&
      SPECIALIST_API_ALLOW.some((p) => isPathUnder(pathname, p))
    ) &&
    !(
      session.role === 'ADMIN_PROCUREMENT' &&
      PROCUREMENT_API_ALLOW.some((p) => isPathUnder(pathname, p))
    ) &&
    !(session.role === 'ADMIN_PURCHASING' && isPathUnder(pathname, '/api/mpms/purchasing')) &&
    !(session.role === 'LEADER_PROJECT' && isPathUnder(pathname, '/api/harga-b2c')) &&
    !(session.role === 'ADMIN_PROCUREMENT' && isPathUnder(pathname, '/api/harga-b2c'))
  ) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Leader Sales hanya lihat, kecuali E-Procurement dan Usulan Sales.
  if (
    pathname.startsWith('/api/') &&
    session.role === 'LEADER_SALES' &&
    !leaderSalesMayCall(req.method, pathname)
  ) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Leader Sales hanya dapat melihat data' },
      { status: 403 },
    )
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}