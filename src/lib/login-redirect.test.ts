import { mabelHubPath, postLoginPath } from './login-redirect'

describe('postLoginPath', () => {
  it('admin specialist dan sales langsung ke dashboard QMS', () => {
    expect(postLoginPath('ADMIN_SPECIALIST')).toBe('/qms')
    expect(postLoginPath('SALES')).toBe('/qms')
  })

  it('leader dan superadmin memilih portal dulu', () => {
    expect(postLoginPath('LEADER')).toBe('/portal')
    expect(postLoginPath('SUPERADMIN')).toBe('/portal')
  })

  it('role lain masuk ke MabelHub seperti biasa', () => {
    expect(postLoginPath('ADMIN')).toBe('/dashboard-response')
    expect(postLoginPath('ADMIN_SALES')).toBe('/dashboard-request')
    expect(postLoginPath(undefined)).toBe('/dashboard-request')
  })

  it('MabelHub: admin ke dashboard response, lainnya ke dashboard request', () => {
    expect(mabelHubPath('SUPERADMIN')).toBe('/dashboard-response')
    expect(mabelHubPath('LEADER')).toBe('/dashboard-request')
  })
})
