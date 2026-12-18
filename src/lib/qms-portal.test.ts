import { overdueCount, pendingApproval, summarizeByStatus } from './qms-portal'

describe('summarizeByStatus', () => {
  it('menghitung per status dan menganggap kosong sebagai Masuk', () => {
    const s = summarizeByStatus([
      { statusUsulan: 'Masuk' },
      { statusUsulan: null },
      { statusUsulan: 'drafting' },
      { statusUsulan: 'Proses' },
      { statusUsulan: 'Done' },
      { statusUsulan: 'Cancel' },
      { statusUsulan: 'Hold' },
    ])
    expect(s).toEqual({ total: 7, Masuk: 2, Drafting: 2, Done: 1, Cancel: 1, Hold: 1 })
  })

  it('mengabaikan status asing dari hitungan per status', () => {
    const s = summarizeByStatus([{ statusUsulan: 'Aneh' }])
    expect(s.total).toBe(1)
    expect(s.Masuk + s.Drafting + s.Done + s.Cancel + s.Hold).toBe(0)
  })

  it('pendingApproval = total dikurangi yang sudah ditutup', () => {
    const s = summarizeByStatus([{ statusUsulan: 'Masuk' }, { statusUsulan: 'Done' }, { statusUsulan: 'Cancel' }])
    expect(pendingApproval(s)).toBe(1)
  })
})

describe('overdueCount', () => {
  const now = new Date('2026-12-14T00:00:00Z').getTime()

  it('menghitung yang masih berjalan dan lewat deadline', () => {
    expect(
      overdueCount(
        [
          { statusUsulan: 'Masuk', deadlineUsulan: '2026-12-01' },
          { statusUsulan: 'Done', deadlineUsulan: '2026-12-01' },
          { statusUsulan: 'Cancel', deadlineUsulan: '2026-12-01' },
          { statusUsulan: 'Drafting', deadlineUsulan: '2027-01-01' },
          { statusUsulan: 'Hold', deadlineUsulan: null },
          { statusUsulan: 'Masuk', deadlineUsulan: 'bukan-tanggal' },
        ],
        now,
      ),
    ).toBe(1)
  })
})
