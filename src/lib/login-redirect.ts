/** Halaman MabelHub (portal lama) menurut role; dipakai juga oleh pilihan portal. */
export function mabelHubPath(role: string | undefined | null): string {
  return role === 'SUPERADMIN' || role === 'ADMIN' || role === 'ADMIN_SPECIALIST'
    ? '/dashboard-response'
    : '/dashboard-request'
}

/** Halaman awal MPMS: Leader hanya punya Persetujuan, role lain di dashboard. */
export function mpmsPath(role: string | undefined | null): string {
  return role === 'LEADER_SPECIALIST' ? '/mpms/persetujuan' : '/mpms'
}

/**
 * Tujuan setelah login: Admin Specialist, Admin Sales, dan Sales langsung ke dashboard QMS,
 * Leader dan Superadmin memilih portal (QMS / MabelHub), role lain ke MabelHub.
 */
export function postLoginPath(role: string | undefined | null): string {
  if (role === 'ADMIN_SPECIALIST' || role === 'SALES' || role === 'ADMIN_SALES') return '/qms'
  if (role === 'LEADER_SALES' || role === 'LEADER_SPECIALIST' || role === 'SUPERADMIN') return '/portal'
  if (role === 'ADMIN_PROCUREMENT') return '/mpms'
  if (role === 'ADMIN_PURCHASING') return '/mpms/surat'
  if (role === 'LEADER_PROJECT') return '/harga-b2c'
  return mabelHubPath(role)
}
