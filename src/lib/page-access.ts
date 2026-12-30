import { B2C_ROLES } from '@/lib/harga-b2c'
import { can } from '@/lib/permissions'
import { PROCUREMENT_APPROVER_ROLES, PROCUREMENT_ROLES } from '@/lib/procurement'
import { PURCHASING_ROLES } from '@/lib/purchase-letter'
import { canAccessQmsPath } from '@/lib/qms-access'
import { ROLES, hasSuperView, isLeaderRole, type Role } from '@/lib/roles'

type Rule = [RegExp, (role: Role) => boolean]

const under = (...paths: string[]) => new RegExp(`^(?:${paths.join('|')})(?:/|$)`)
const oneOf = (roles: readonly Role[]) => (role: Role) => roles.includes(role)
const superadmin = oneOf(['SUPERADMIN'])
const admin = oneOf(['SUPERADMIN', 'ADMIN'])
const sales = (role: Role) => admin(role) || isLeaderRole(role) || role === 'SALES'

// Aturan pertama yang cocok berlaku; halaman yang tidak terdaftar terbuka untuk semua role yang login.
const RULES: Rule[] = [
  [under('/mpms/persetujuan'), oneOf(PROCUREMENT_APPROVER_ROLES)],
  [under('/mpms/surat'), oneOf(PURCHASING_ROLES)],
  [under('/mpms'), oneOf(PROCUREMENT_ROLES)],
  [under('/add-user', '/category', '/manajemen-ttd', '/mapping-admin-spesialisasi', '/parameters', '/settings', '/supplier', '/teams'), hasSuperView],
  [under('/mapping-segmen-sales'), superadmin],
  [under('/kontrak', '/data-fee', '/data-project', '/katalog-produk/kelola', '/katalog-produk/tambah', '/katalog-produk/[^/]+/edit'), admin],
  [under('/monitoring-leader'), (role) => role === 'SUPERADMIN' || isLeaderRole(role)],
  [under('/plan-activity', '/rekapitulasi-visit', '/tracking-b2b', '/tracking-b2g', '/tracking-satker'), (role) => sales(role) || role === 'ADMIN_SALES'],
  [under('/tambah-instansi'), sales],
  [under('/dashboard-response'), (role) => admin(role) || isLeaderRole(role) || role === 'ADMIN_SPECIALIST'],
  [under('/e-procurement-response'), (role) => admin(role) || isLeaderRole(role) || role === 'ADMIN_SPECIALIST'],
  [under('/rekapitulasi-response'), (role) => admin(role) || isLeaderRole(role)],
  [under('/approval-eprocurement'), (role) => can('request.approve', role)],
  [under('/usulan-sales'), (role) => can('proposal.manage', role)],
  [under('/harga-b2c'), oneOf(B2C_ROLES as readonly Role[])],
]

/** Boleh-tidaknya role membuka halaman (bukan API). Dipakai middleware supaya halaman terlarang tidak sempat tampil. */
export function canAccessPage(role: string | undefined, pathname: string): boolean {
  const known = (ROLES as readonly string[]).includes(role ?? '') ? (role as Role) : undefined
  if (pathname === '/qms' || pathname.startsWith('/qms/')) return canAccessQmsPath(known, pathname)
  const rule = RULES.find(([pattern]) => pattern.test(pathname))
  return !rule || (!!known && rule[1](known))
}
