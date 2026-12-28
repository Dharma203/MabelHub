import { getMenuByRole, MENU_SECTIONS } from '@/lib/menu'
import { ROLES } from '@/lib/roles'

describe('menu master sidebar', () => {
  it('setiap judul section dan href hanya ada sekali di menu master', () => {
    const titles = MENU_SECTIONS.map((s) => s.title)
    const hrefs = MENU_SECTIONS.flatMap((s) => s.items.map((i) => i.href))

    expect(new Set(titles).size).toBe(titles.length)
    expect(new Set(hrefs).size).toBe(hrefs.length)
  })

  it('menu QMS paling atas untuk role yang punya portal QMS', () => {
    for (const role of ['SUPERADMIN', 'ADMIN_SPECIALIST', 'LEADER_SPECIALIST', 'SALES'] as const) {
      const first = getMenuByRole(role)[0]
      expect(first.title).toBe('QMS')
      expect(first.items.map((i) => i.href)).toEqual(['/qms'])
    }
    expect(getMenuByRole('TELEMARKETING').map((s) => s.title)).not.toContain('QMS')
  })

  it('tidak ada role yang melihat section kosong', () => {
    for (const role of ROLES) {
      for (const section of getMenuByRole(role)) {
        expect(section.items.length).toBeGreaterThan(0)
      }
    }
  })

  it('SUPERADMIN melihat E-PROCUREMENT sebagai satu section yang memuat item admin', () => {
    const superadmin = getMenuByRole('SUPERADMIN')

    expect(superadmin.filter((s) => s.title === 'E-PROCUREMENT')).toHaveLength(1)
    expect(superadmin.map((s) => s.title)).not.toContain('ADMIN')
    expect(
      superadmin
        .find((s) => s.title === 'E-PROCUREMENT')
        ?.items.map((i) => i.href),
    ).toEqual([
      '/dashboard-response',
      '/e-procurement',
      '/usulan-sales',
      '/e-procurement-response',
      '/rekapitulasi-Eproc',
      '/rekapitulasi-response',
      '/approval-eprocurement',
    ])
  })

  it('ADMIN_SPECIALIST hanya melihat item E-PROCUREMENT yang diizinkan', () => {
    const specialist = getMenuByRole('ADMIN_SPECIALIST')

    expect(
      specialist
        .find((s) => s.title === 'E-PROCUREMENT')
        ?.items.map((i) => i.href),
    ).toEqual([
      '/dashboard-response',
      '/e-procurement',
      '/e-procurement-response',
      '/rekapitulasi-Eproc',
    ])
  })

  it('label item yang sama tidak berbeda antar role', () => {
    const superadminLabel = new Map(
      getMenuByRole('SUPERADMIN').flatMap((s) =>
        s.items.map((i) => [i.href, i.label] as const),
      ),
    )

    for (const section of getMenuByRole('ADMIN_SPECIALIST')) {
      for (const item of section.items) {
        expect(superadminLabel.get(item.href)).toBe(item.label)
      }
    }
  })

  it('menu procurement hanya untuk Admin Procurement dan Superadmin', () => {
    const hrefs = (role: Parameters<typeof getMenuByRole>[0]) =>
      getMenuByRole(role).flatMap((s) => s.items.map((i) => i.href))

    expect(hrefs('ADMIN_PROCUREMENT')).toEqual(['/mpms', '/harga-b2c'])
    expect(hrefs('LEADER_PROJECT')).toContain('/harga-b2c')
    expect(hrefs('SALES')).not.toContain('/harga-b2c')
    expect(hrefs('SUPERADMIN')).toContain('/mpms')
    expect(hrefs('LEADER_SPECIALIST')).toContain('/mpms/persetujuan')
    expect(hrefs('LEADER_SPECIALIST')).not.toContain('/mpms')
    expect(hrefs('ADMIN_SPECIALIST')).not.toContain('/mpms')
  })

  it('role tanpa akses menu tidak melihat section apa pun', () => {
    expect(getMenuByRole('PURCHASING')).toEqual([])
  })
})
