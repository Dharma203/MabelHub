import type { Role } from '@/lib/roles'
export type { Role }

export type MenuItem = {
  label: string
  href: string
  icon: string
  roles: readonly Role[]
}

export type MenuSection = {
  title: string
  icon: string
  href?: string
  items: MenuItem[]
}

// Satu menu master untuk semua role: judul, label, ikon, dan urutan sama.
// Role hanya menentukan item mana yang tampil lewat `roles`.
export const MENU_SECTIONS: MenuSection[] = [
  {
    title: 'QMS',
    icon: 'LayoutDashboard',
    items: [
      {
        label: 'QMS',
        href: '/qms',
        icon: 'LayoutDashboard',
        roles: [
          'SUPERADMIN',
          'ADMIN',
          'ADMIN_SALES',
          'ADMIN_SPECIALIST',
          'LEADER_SPECIALIST',
          'SALES',
        ],
      },
    ],
  },
  {
    title: 'TELEMARKETING',
    icon: 'Bot',
    items: [
      {
        label: 'Input Database',
        href: '/input-database',
        icon: 'Bot',
        roles: ['SUPERADMIN', 'TELEMARKETING'],
      },
      {
        label: 'Tracking Database',
        href: '/tracking-database',
        icon: 'Database',
        roles: ['SUPERADMIN', 'TELEMARKETING'],
      },
      {
        label: 'Tracking Broadcast',
        href: '/tracking-broadcast',
        icon: 'MessageCircleCode',
        roles: ['SUPERADMIN', 'TELEMARKETING'],
      },
      {
        label: 'Tracking Call',
        href: '/tracking-call',
        icon: 'Phone',
        roles: ['SUPERADMIN', 'TELEMARKETING'],
      },
      {
        label: 'Report Progres',
        href: '/report-progres',
        icon: 'FileText',
        roles: ['SUPERADMIN', 'TELEMARKETING'],
      },
    ],
  },
  {
    title: 'DATABASE',
    icon: 'Database',
    items: [
      {
        label: 'Database Prospek',
        href: '/database-prospek',
        icon: 'DatabaseZap',
        roles: ['SUPERADMIN', 'TELEMARKETING', 'LEADER_SPECIALIST', 'SALES'],
      },
      {
        label: 'Database Tracking',
        href: '/database-tracking',
        icon: 'Database',
        roles: ['LEADER_SPECIALIST', 'SALES'],
      },
    ],
  },
  {
    title: 'SALES',
    icon: 'User',
    items: [
      {
        label: 'Validasi Sales',
        href: '/validasi-sales',
        icon: 'User',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST'],
      },
      {
        label: 'Submit Plan',
        href: '/sales-report-system',
        icon: 'FileText',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST'],
      },
      {
        label: 'Plan',
        href: '/list-plan',
        icon: 'Book',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST'],
      },
      {
        label: 'Realisasi',
        href: '/realisasi-plan',
        icon: 'Check',
        roles: ['SUPERADMIN'],
      },
      {
        label: 'Tracking',
        href: '/tracking',
        icon: 'BarChart',
        roles: ['SUPERADMIN'],
      },
    ],
  },
  {
    title: 'VISIT',
    icon: 'CalendarCheck',
    items: [
      {
        label: 'Dashboard Visit',
        href: '/dashboard-request',
        icon: 'LayoutDashboard',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST', 'SALES'],
      },
      {
        label: 'Plan Activity',
        href: '/plan-activity',
        icon: 'MapPin',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST', 'SALES'],
      },
      {
        label: 'Visit Dashboard',
        href: '/rekapitulasi-visit',
        icon: 'BarChart3',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST', 'SALES'],
      },
      {
        label: 'Tracking Satuan Kerja',
        href: '/tracking-satker',
        icon: 'Building2',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST', 'SALES'],
      },
      {
        label: 'Tracking Visit B2G',
        href: '/tracking-b2g',
        icon: 'Building',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST', 'SALES'],
      },
      {
        label: 'Tracking Visit B2B',
        href: '/tracking-b2b',
        icon: 'Building',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST', 'SALES'],
      },
    ],
  },
  {
    title: 'MONITORING',
    icon: 'Activity',
    items: [
      {
        label: 'Instansi No Phone',
        href: '/monitoring-leader',
        icon: 'Phone',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST'],
      },
    ],
  },
  {
    title: 'E-PROCUREMENT',
    icon: 'ShoppingCart',
    items: [
      {
        label: 'Dashboard',
        href: '/dashboard-response',
        icon: 'CheckSquare',
        roles: ['SUPERADMIN', 'ADMIN', 'ADMIN_SPECIALIST', 'LEADER_SPECIALIST'],
      },
      {
        label: 'Form E-Procurement',
        href: '/e-procurement',
        icon: 'FilePlus',
        roles: ['SUPERADMIN', 'ADMIN', 'ADMIN_SPECIALIST', 'LEADER_SPECIALIST', 'SALES'],
      },
      {
        label: 'Usulan Sales',
        href: '/usulan-sales',
        icon: 'FileText',
        roles: ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES', 'LEADER_SPECIALIST', 'SALES'],
      },
      {
        label: 'Request E-Procurement',
        href: '/e-procurement-response',
        icon: 'ClipboardList',
        roles: ['SUPERADMIN', 'ADMIN', 'ADMIN_SPECIALIST', 'LEADER_SPECIALIST'],
      },
      {
        label: 'Tracking E-Procurement',
        href: '/rekapitulasi-Eproc',
        icon: 'PieChart',
        roles: ['SUPERADMIN', 'ADMIN_SPECIALIST', 'LEADER_SPECIALIST', 'SALES'],
      },
      {
        label: 'Tracking Admin',
        href: '/rekapitulasi-response',
        icon: 'BarChart',
        roles: ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST'],
      },
      {
        label: 'Approval E-Procurement',
        href: '/approval-eprocurement',
        icon: 'ClipboardCheck',
        roles: ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST'],
      },
    ],
  },
  {
    title: 'MPMS',
    icon: 'HandCoins',
    items: [
      {
        label: 'Procurement',
        href: '/mpms',
        icon: 'HandCoins',
        roles: ['SUPERADMIN', 'ADMIN_PROCUREMENT'],
      },
      {
        label: 'Persetujuan Procurement',
        href: '/mpms/persetujuan',
        icon: 'ClipboardCheck',
        roles: ['SUPERADMIN', 'LEADER_SPECIALIST'],
      },
    ],
  },
  {
    title: 'KONTRAK',
    icon: 'FileSignature',
    items: [
      {
        label: 'Tambah Kontrak',
        href: '/kontrak',
        icon: 'FilePlus',
        roles: ['SUPERADMIN', 'ADMIN'],
      },
      {
        label: 'Dokumentasi Project',
        href: '/dokumentasi-project',
        icon: 'FileText',
        roles: ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST', 'SALES'],
      },
    ],
  },
  {
    title: 'FINANCE',
    icon: 'Banknote',
    items: [
      {
        label: 'Data Project',
        href: '/data-project',
        icon: 'FolderKanban',
        roles: ['SUPERADMIN', 'ADMIN'],
      },
      {
        label: 'Data Fee',
        href: '/data-fee',
        icon: 'BadgePercent',
        roles: ['SUPERADMIN', 'ADMIN'],
      },
    ],
  },
  {
    title: 'INSTANSI',
    icon: 'Building2',
    items: [
      {
        label: 'Daftar Instansi',
        href: '/instansi',
        icon: 'Building2',
        roles: ['SUPERADMIN'],
      },
      {
        label: 'Tambah Instansi',
        href: '/tambah-instansi',
        icon: 'PlusSquare',
        roles: ['SUPERADMIN'],
      },
    ],
  },
  {
    title: 'PRODUCT HUB',
    icon: 'Package',
    items: [
      {
        label: 'Katalog Produk',
        href: '/katalog-produk',
        icon: 'ShoppingBag',
        roles: ['SUPERADMIN', 'TELEMARKETING', 'ADMIN', 'LEADER_SPECIALIST', 'SALES'],
      },
      {
        label: 'Kelola Katalog',
        href: '/katalog-produk/kelola',
        icon: 'SlidersHorizontal',
        roles: ['SUPERADMIN', 'ADMIN'],
      },
      {
        label: 'Tambah Produk',
        href: '/katalog-produk/tambah',
        icon: 'PlusSquare',
        roles: ['SUPERADMIN', 'ADMIN'],
      },
      {
        label: 'Dokumen Produk',
        href: '/produk',
        icon: 'FileText',
        roles: ['SUPERADMIN', 'TELEMARKETING', 'ADMIN', 'LEADER_SPECIALIST', 'SALES'],
      },
    ],
  },
  {
    title: 'SUMMARIZE',
    icon: 'Book',
    items: [
      {
        label: 'Tracking Summary Database',
        href: '/tracking-summary',
        icon: 'BookIcon',
        roles: ['SUPERADMIN'],
      },
    ],
  },
  {
    title: 'MANAJEMEN',
    icon: 'ShieldCheck',
    items: [
      {
        label: 'Add User',
        href: '/add-user',
        icon: 'UserPlus',
        roles: ['SUPERADMIN'],
      },
      { label: 'Teams', href: '/teams', icon: 'Users', roles: ['SUPERADMIN'] },
      {
        label: 'Parameter',
        href: '/parameters',
        icon: 'Settings',
        roles: ['SUPERADMIN'],
      },
      {
        label: 'Supplier',
        href: '/supplier',
        icon: 'Truck',
        roles: ['SUPERADMIN'],
      },
      {
        label: 'Harga B2C',
        href: '/harga-b2c',
        icon: 'Tags',
        roles: ['SUPERADMIN', 'LEADER_PROJECT', 'ADMIN_PROCUREMENT'],
      },
      {
        label: 'Category',
        href: '/category',
        icon: 'Tags',
        roles: ['SUPERADMIN'],
      },
      {
        label: 'Manajemen TTD',
        href: '/manajemen-ttd',
        icon: 'FileSignature',
        roles: ['SUPERADMIN'],
      },
      {
        label: 'Mapping Admin Spesialisasi',
        href: '/mapping-admin-spesialisasi',
        icon: 'UserCog',
        roles: ['SUPERADMIN'],
      },
      {
        label: 'Mapping Segmen Sales',
        href: '/mapping-segmen-sales',
        icon: 'UserCog',
        roles: ['SUPERADMIN'],
      },
      {
        label: 'Settings',
        href: '/settings',
        icon: 'SlidersHorizontal',
        roles: ['SUPERADMIN'],
      },
    ],
  },
]

// Hanya item yang memuat `role` yang tampil; section tanpa item disembunyikan.
export function getMenuByRole(role: Role): MenuSection[] {
  return MENU_SECTIONS.flatMap((section) => {
    // Leader Sales melihat semua menu; hak tulisnya dibatasi di server (middleware).
    const items = section.items.filter((item) => role === 'LEADER_SALES' || item.roles.includes(role))
    return items.length > 0 ? [{ ...section, items }] : []
  })
}
