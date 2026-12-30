import { isPastDeadline, salesContribution, klpdThisYear, overdueCount, pendingApproval, summarizeByStatus, upcomingDeadlines } from './qms-portal'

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
    expect(s).toEqual({ total: 7, Masuk: 2, Drafting: 1, Proses: 1, Done: 1, Cancel: 1, Hold: 1 })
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

describe('isPastDeadline', () => {
  it('deadline hari ini (WIB) belum terlambat, kemarin terlambat', () => {
    const now = new Date('2026-12-29T16:59:00Z').getTime() // 23:59 WIB
    expect(isPastDeadline('2026-12-29', now)).toBe(false)
    expect(isPastDeadline('2026-12-28', now)).toBe(true)
    expect(isPastDeadline('2026-12-29', now + 60_000)).toBe(true)
    expect(isPastDeadline(null, now)).toBe(false)
  })
})

describe('upcomingDeadlines', () => {
  it('mengurutkan dari deadline terdekat, melewatkan Done/Cancel/tanpa deadline, dan membatasi jumlah', () => {
    const rows = [
      { id: 'c', statusUsulan: 'Masuk', deadlineUsulan: '2026-12-30' },
      { id: 'a', statusUsulan: 'Drafting', deadlineUsulan: '2026-12-20' },
      { id: 'x', statusUsulan: 'Done', deadlineUsulan: '2026-12-01' },
      { id: 'y', statusUsulan: 'Cancel', deadlineUsulan: '2026-12-02' },
      { id: 'z', statusUsulan: 'Masuk', deadlineUsulan: null },
      { id: 'b', statusUsulan: 'Hold', deadlineUsulan: '2026-12-25' },
    ]
    expect(upcomingDeadlines(rows).map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(upcomingDeadlines(rows, 2).map((r) => r.id)).toEqual(['a', 'b'])
  })
})

describe("klpdThisYear", () => {
  const now = new Date("2026-06-15T00:00:00Z");
  it("hanya tahun berjalan, urut terbanyak, sisanya Lainnya", () => {
    const rows = [
      { klpd: "A", tanggalSubmit: "2026-01-02T00:00:00Z" },
      { klpd: "A", tanggalSubmit: "2026-03-02T00:00:00Z" },
      { klpd: "B", tanggalSubmit: "2026-03-02T00:00:00Z" },
      { klpd: "C", tanggalSubmit: "2026-03-02T00:00:00Z" },
      { klpd: "A", tanggalSubmit: "2025-12-01T00:00:00Z" },
      { klpd: "", tanggalSubmit: "2026-04-01T00:00:00Z" },
    ];
    expect(klpdThisYear(rows, now, 2)).toEqual([
      { label: "A", total: 2 },
      { label: "B", total: 1 },
      { label: "Lainnya", total: 2 },
    ]);
  });
});

describe("salesContribution", () => {
  it("hitung per sales pada tahun itu saja, terbanyak dulu", () => {
    const rows = [
      { name: "Ani", date: "2026-03-01T00:00:00Z" },
      { name: " Budi ", date: "2026-05-01T00:00:00Z" },
      { name: "Budi", date: "2026-06-01T00:00:00Z" },
      { name: "Ani", date: "2025-12-31T10:00:00Z" },
      { name: "", date: "2026-01-02T00:00:00Z" },
      { name: "Citra", date: null },
    ];
    expect(salesContribution(rows, 2026)).toEqual([
      { label: "Budi", total: 2 },
      { label: "Ani", total: 1 },
      { label: "Tanpa nama", total: 1 },
    ]);
    expect(salesContribution(rows, 2026, 1)).toEqual([
      { label: "Budi", total: 2 },
      { label: "Lainnya", total: 2 },
    ]);
  });
});
