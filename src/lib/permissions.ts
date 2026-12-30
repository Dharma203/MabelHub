import type { Role } from '@/lib/roles'

/**
 * Satu-satunya tempat daftar role per aksi. Route, halaman, dan helper membaca dari sini
 * supaya aturan akses tidak tersebar. Menu sidebar (`menu.ts`) dan allow-list path di
 * `middleware.ts` masih punya daftar sendiri.
 */
export const PERMISSIONS = {
  /** Membuat request/Form Quotation dan mengunggah foto merek. */
  'request.create': ['SALES', 'LEADER_SALES', 'LEADER_SPECIALIST', 'SUPERADMIN', 'ADMIN', 'ADMIN_SPECIALIST', 'ADMIN_SALES'],
  /** Mengisi penerima tugas (assign) saat membuat request tanpa pengecekan tim. */
  'request.assign.create': ['SUPERADMIN', 'ADMIN'],
  /** Mengisi penerima tugas saat merevisi request tanpa pengecekan tim. */
  'request.assign.revise': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES'],
  /** Melihat semua request tanpa batas pemilik. */
  'request.seeAll': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES'],
  /** Merevisi request milik siapa pun. */
  'request.reviseAny': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES'],
  /** Mengerjakan antrean e-procurement (ambil, buka, ubah status). */
  'request.queue': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES', 'ADMIN_SPECIALIST'],
  /** Mengisi response admin per barang. */
  'request.adminResponse': ['ADMIN', 'SUPERADMIN', 'ADMIN_SPECIALIST'],
  /** Membuka detail request dan foto merek. */
  'request.detail': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES', 'ADMIN_SPECIALIST', 'LEADER_SALES', 'LEADER_SPECIALIST'],
  /** Mengambil alih request dari admin lain. */
  'request.takeover': ['ADMIN_SPECIALIST'],
  /** Koreksi, status akhir, dan persetujuan di halaman approval. */
  'request.approve': ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST'],
  /** Mengirim SPH lewat email. */
  'sph.email': ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST'],
  /** Mengunduh dokumen SPH yang nomor suratnya sudah terbit. */
  'sph.quotation': ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST', 'SALES', 'LEADER_SALES', 'ADMIN_SALES'],
  /** Menerbitkan nomor surat SPH. */
  'sph.issue': ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST'],
  /** Usulan sales (SPH Mandiri) dan tanda tangan penawaran. */
  'proposal.manage': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES', 'LEADER_SALES', 'LEADER_SPECIALIST', 'SALES'],
  /** Membuat usulan atas nama sales mana pun. */
  'proposal.anySales': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES'],
  /** Penerima notifikasi task baru dan revisi. */
  'notify.eprocAdmins': ['SUPERADMIN', 'ADMIN', 'ADMIN_SPECIALIST'],
  /** Penerima notifikasi usulan sales. */
  'notify.proposalAdmins': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES'],
  'admin.superadmin': ['SUPERADMIN'],
  'admin.adminOrSuperadmin': ['SUPERADMIN', 'ADMIN'],
  'sales.leaderOrSales': ['LEADER_SALES', 'LEADER_SPECIALIST', 'SALES'],
} as const satisfies Record<string, readonly Role[]>

export type Permission = keyof typeof PERMISSIONS

/** Daftar role untuk satu aksi, bertipe `Role[]` agar bisa dipakai `includes` dan `assertRole`. */
export const rolesFor = (action: Permission): readonly Role[] => PERMISSIONS[action]

export function can(action: Permission, role: unknown): boolean {
  return (PERMISSIONS[action] as readonly unknown[]).includes(role)
}
