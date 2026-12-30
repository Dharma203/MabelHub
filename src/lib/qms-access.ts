import { canSeeKontrak } from '@/lib/kontrak'
import { isLeaderRole, isLeaderSalesPortal, type Role } from '@/lib/roles'

/** Portal QMS yang dilihat tiap role; menu dan halamannya berbeda per portal. */
export type QmsPortal = 'specialist' | 'sales' | 'leader'

export function portalOf(role: Role | undefined | null): QmsPortal {
  if (role === 'SALES') return 'sales'
  if (isLeaderRole(role) || role === 'ADMIN_SALES') return 'leader'
  return 'specialist'
}

const SALES_PREFIX = '/qms/sales'
const LEADER_PREFIX = '/qms/leader'

/** Halaman yang dipakai semua role (Product & Data, Activity). */
const SHARED_PATHS = ['/qms/catalog', '/qms/prices', '/qms/notifications']

const isUnder = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`)

/** Bagian /qms yang boleh dibuka role; selain itu dialihkan ke dashboard. */
export function canAccessQmsPath(
  role: Role | undefined | null,
  pathname: string,
): boolean {
  if (!role) return false
  if (isUnder(pathname, '/qms/kontrak')) return canSeeKontrak(role)
  if (role === 'SUPERADMIN' || isLeaderSalesPortal(role)) return true
  if (SHARED_PATHS.some((p) => isUnder(pathname, p))) return true
  const inSales = isUnder(pathname, SALES_PREFIX)
  const inLeader = isUnder(pathname, LEADER_PREFIX)
  switch (portalOf(role)) {
    case 'sales':
      return !inLeader && (inSales || pathname === '/qms')
    case 'leader':
      // Leader juga mengajukan request/usulan lewat halaman Pengajuan milik sales.
      return inSales || inLeader || pathname === '/qms'
    default:
      return !inSales && !inLeader
  }
}
