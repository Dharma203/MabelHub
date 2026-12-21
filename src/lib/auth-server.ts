import { verifySession, type SessionPayload } from '@/lib/jwt'
import { rolesFor } from '@/lib/permissions'
import { Role } from '@/lib/roles'

function getTokenFromReq(req: Request) {
  const cookie = req.headers.get('cookie') || ''
  const match = cookie.match(/(?:^|;\s*)session=([^;]+)/)
  return match?.[1] ? decodeURIComponent(match[1]) : ''
}

export function getSession(req: Request): SessionPayload | null {
  const token = getTokenFromReq(req)
  if (!token) return null
  return verifySession(token)
}

export function assertLoggedIn(req: Request) {
  const session = getSession(req)
  if (!session) {
    return { ok: false as const, status: 401, error: 'UNAUTHORIZED' }
  }
  return { ok: true as const, session }
}

export function assertRole(
  req: Request,
  allowed: readonly Role[],
  message?: string,
) {
  const auth = assertLoggedIn(req)
  if (!auth.ok) return auth
  // Leader Sales: semua endpoint baca terbuka; tulis dibatasi di middleware (leaderSalesMayCall).
  const viewOnlyPass = auth.session.role === 'LEADER_SALES' && ['GET', 'HEAD'].includes(req.method)
  if (!viewOnlyPass && !allowed.includes(auth.session.role)) {
    return {
      ok: false as const,
      status: 403,
      error: message ?? `FORBIDDEN: ${allowed.join('/')} only`,
    }
  }
  return auth
}

export function assertSuperadmin(req: Request) {
  return assertRole(req, rolesFor('admin.superadmin'), 'FORBIDDEN: SUPERADMIN only')
}

export function assertAdminOrSuperadmin(req: Request) {
  return assertRole(
    req,
    rolesFor('admin.adminOrSuperadmin'),
    'ADMIN/SUPERADMIN only',
  )
}

/** Antrean e-procurement juga dikerjakan ADMIN_SPECIALIST. */
export function assertEProcAdmin(req: Request) {
  return assertRole(
    req,
    rolesFor('request.queue'),
    'ADMIN e-procurement only',
  )
}

export function assertLeaderOrSales(req: Request) {
  return assertRole(
    req,
    rolesFor('sales.leaderOrSales'),
    'LEADER/SALES only',
  )
}
