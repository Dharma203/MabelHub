import { postLoginPath } from './login-redirect'
import { canAccessPage } from './page-access'
import { ROLES } from './roles'

describe('canAccessPage', () => {
  it.each([
    ['SALES', '/qms/vendor'],
    ['SALES', '/qms/vendor/abc'],
    ['SALES', '/supplier'],
    ['SALES', '/mpms'],
    ['SALES', '/katalog-produk/1/edit'],
    ['LEADER_SPECIALIST', '/mpms/surat'],
    ['TELEMARKETING', '/kontrak'],
  ])('%s ditolak di %s', (role, path) => {
    expect(canAccessPage(role, path)).toBe(false)
  })

  it.each([
    ['SALES', '/qms/sales/usulan'],
    ['SALES', '/katalog-produk/1'],
    ['SALES', '/supplier-lain'],
    ['LEADER_SPECIALIST', '/mpms/persetujuan/REQ-1'],
    ['ADMIN_PURCHASING', '/mpms/surat'],
    ['LEADER_SALES', '/supplier'],
  ])('%s boleh membuka %s', (role, path) => {
    expect(canAccessPage(role, path)).toBe(true)
  })

  // Tujuan pengalihan harus boleh dibuka, kalau tidak terjadi redirect berulang.
  it.each(ROLES)('halaman awal %s boleh dibuka', (role) => {
    expect(canAccessPage(role, postLoginPath(role))).toBe(true)
  })
})
