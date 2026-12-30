import { PERMISSIONS, can, rolesFor, type Permission } from './permissions'
import { ROLES } from './roles'
import { APPROVAL_ROLES } from './approval-edit'
import { PROPOSAL_ROLES } from './sales-proposal'

// Daftar lama (sebelum dipusatkan) dikunci di sini: mengubah akses harus mengubah test ini juga.
const EXPECTED: Record<Permission, string[]> = {
  'request.create': ['SALES', 'LEADER_SALES', 'LEADER_SPECIALIST', 'SUPERADMIN', 'ADMIN', 'ADMIN_SPECIALIST', 'ADMIN_SALES'],
  'request.assign.create': ['SUPERADMIN', 'ADMIN'],
  'request.assign.revise': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES'],
  'request.seeAll': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES'],
  'request.reviseAny': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES'],
  'request.queue': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES', 'ADMIN_SPECIALIST'],
  'request.adminResponse': ['ADMIN', 'SUPERADMIN', 'ADMIN_SPECIALIST'],
  'request.detail': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES', 'ADMIN_SPECIALIST', 'LEADER_SALES', 'LEADER_SPECIALIST'],
  'request.takeover': ['ADMIN_SPECIALIST'],
  'request.approve': ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST'],
  'sph.email': ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST'],
  'sph.quotation': ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST', 'SALES', 'LEADER_SALES', 'ADMIN_SALES'],
  'sph.issue': ['SUPERADMIN', 'ADMIN', 'LEADER_SPECIALIST'],
  'proposal.manage': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES', 'LEADER_SALES', 'LEADER_SPECIALIST', 'SALES'],
  'proposal.anySales': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES'],
  'notify.eprocAdmins': ['SUPERADMIN', 'ADMIN', 'ADMIN_SPECIALIST'],
  'notify.proposalAdmins': ['SUPERADMIN', 'ADMIN', 'ADMIN_SALES'],
  'admin.superadmin': ['SUPERADMIN'],
  'admin.adminOrSuperadmin': ['SUPERADMIN', 'ADMIN'],
  'sales.leaderOrSales': ['LEADER_SALES', 'LEADER_SPECIALIST', 'SALES'],
}

describe('PERMISSIONS', () => {
  it('sama persis dengan daftar akses sebelum dipusatkan', () => {
    expect(PERMISSIONS).toEqual(EXPECTED)
  })

  it('hanya memuat role yang dikenal dan tanpa duplikat', () => {
    for (const roles of Object.values(PERMISSIONS)) {
      expect(new Set(roles).size).toBe(roles.length)
      for (const role of roles) expect(ROLES).toContain(role)
    }
  })

  it('can() menolak role tak dikenal dan kosong', () => {
    expect(can('request.approve', 'LEADER_SPECIALIST')).toBe(true)
    expect(can('request.approve', 'SALES')).toBe(false)
    expect(can('request.approve', undefined)).toBe(false)
    expect(can('request.approve', 'leader_specialist')).toBe(false)
  })

  it('konstanta lama masih menunjuk ke peta yang sama', () => {
    expect(APPROVAL_ROLES).toEqual(rolesFor('request.approve'))
    expect(PROPOSAL_ROLES).toEqual(rolesFor('proposal.manage'))
  })
})
