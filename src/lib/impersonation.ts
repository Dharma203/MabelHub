import { isRole, type Role } from '@/lib/roles'

/** Cookie berisi sesi superadmin asli selama "Login As" berlangsung. */
export const ORIGIN_COOKIE = 'session_origin'

/** Sesi hasil "Login As" sengaja lebih pendek dari sesi login biasa. */
export const IMPERSONATION_TTL_SECONDS = 4 * 60 * 60

export type ImpersonationCandidate = {
  _id: string
  fullName: string
  username: string
  role: Role
}

type UserLike = { role?: unknown; isActive?: boolean }

/** Akun aktif berperan valid, kecuali sesama superadmin. */
export function isImpersonable(user: UserLike | null | undefined): boolean {
  if (!user || user.isActive === false) return false
  return isRole(user.role) && user.role !== 'SUPERADMIN'
}
