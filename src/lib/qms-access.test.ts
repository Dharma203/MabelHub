import { canAccessQmsPath, portalOf } from './qms-access'

describe('portalOf', () => {
  it('memetakan role ke portal', () => {
    expect(portalOf('SALES')).toBe('sales')
    expect(portalOf('LEADER')).toBe('leader')
    expect(portalOf('ADMIN_SPECIALIST')).toBe('specialist')
    expect(portalOf('SUPERADMIN')).toBe('specialist')
    expect(portalOf(undefined)).toBe('specialist')
  })
})

describe('canAccessQmsPath', () => {
  it('sales hanya dashboard dan halaman sales', () => {
    expect(canAccessQmsPath('SALES', '/qms')).toBe(true)
    expect(canAccessQmsPath('SALES', '/qms/sales/usulan')).toBe(true)
    expect(canAccessQmsPath('SALES', '/qms/leader/approval-request')).toBe(false)
    expect(canAccessQmsPath('SALES', '/qms/inbox')).toBe(false)
  })

  it('leader: dashboard, halaman leader, dan Pengajuan', () => {
    expect(canAccessQmsPath('LEADER', '/qms')).toBe(true)
    expect(canAccessQmsPath('LEADER', '/qms/leader/approval-usulan')).toBe(true)
    expect(canAccessQmsPath('LEADER', '/qms/sales/eproc')).toBe(true)
    expect(canAccessQmsPath('LEADER', '/qms/my-tasks')).toBe(false)
  })

  it('admin specialist tidak masuk portal sales/leader', () => {
    expect(canAccessQmsPath('ADMIN_SPECIALIST', '/qms/inbox')).toBe(true)
    expect(canAccessQmsPath('ADMIN_SPECIALIST', '/qms/sales/eproc')).toBe(false)
    expect(canAccessQmsPath('ADMIN_SPECIALIST', '/qms/leader/x')).toBe(false)
  })

  it('awalan mirip tidak lolos', () => {
    expect(canAccessQmsPath('SALES', '/qms/salesx')).toBe(false)
  })

  it('tanpa role ditolak', () => {
    expect(canAccessQmsPath(undefined, '/qms')).toBe(false)
  })
})
