import type { Role } from '@/lib/roles'

/** Portal QMS yang dilihat tiap role; menu dan halamannya berbeda per portal. */
export type QmsPortal = 'specialist' | 'sales' | 'leader'

export function portalOf(role: Role | undefined | null): QmsPortal {
  if (role === 'SALES') return 'sales'
  if (role === 'LEADER') return 'leader'
  return 'specialist'
}

const SALES_PREFIX = '/qms/sales'
const LEADER_PREFIX = '/qms/leader'

const isUnder = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`)

/** Bagian /qms yang boleh dibuka role; selain itu dialihkan ke dashboard. */
export function canAccessQmsPath(
  role: Role | undefined | null,
  pathname: string,
): boolean {
  if (!role) return false
  const inSales = isUnder(pathname, SALES_PREFIX)
  const inLeader = isUnder(pathname, LEADER_PREFIX)
  switch (portalOf(role)) {
    case 'sales':
      return !inLeader && (inSales || pathname === '/qms')
    case 'leader':
      return !inSales && (inLeader || pathname === '/qms')
    default:
      return !inSales && !inLeader
  }
}
