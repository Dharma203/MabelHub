import { normalizeStatus, type EProcStatus } from '@/lib/e-procurement-status'

/** Bentuk minimal baris daftar request untuk ringkasan portal sales/leader. */
export type PortalRow = { statusUsulan?: string | null }

/** "Proses" (sebagian barang sudah dikerjakan admin) dihitung terpisah dari Drafting. */
export type SummaryStatus = EProcStatus | 'Proses'
export const SUMMARY_STATUSES: readonly SummaryStatus[] = ['Masuk', 'Drafting', 'Proses', 'Hold', 'Done', 'Cancel']

export type StatusSummary = { total: number } & Record<SummaryStatus, number>

/** Hitung baris per status (status kosong = Masuk). */
export function summarizeByStatus(rows: readonly PortalRow[]): StatusSummary {
  const summary = { total: rows.length } as StatusSummary
  for (const status of SUMMARY_STATUSES) summary[status] = 0
  for (const row of rows) {
    const key = normalizeStatus(row.statusUsulan)
    if ((SUMMARY_STATUSES as readonly string[]).includes(key)) {
      summary[key as SummaryStatus] += 1
    }
  }
  return summary
}

/** Request yang menunggu keputusan leader: masih berjalan, belum Done/Cancel. */
export function pendingApproval(summary: StatusSummary): number {
  return summary.total - summary.Done - summary.Cancel
}

export type DeadlineRow = PortalRow & { deadlineUsulan?: string | null }

const dayWib = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10)

/** Terlambat mulai sehari setelah deadline (tanggal WIB); deadline hari ini belum terlambat. */
export function isPastDeadline(deadline: string | null | undefined, nowMs: number): boolean {
  const due = deadline ? new Date(deadline).getTime() : NaN
  return Number.isFinite(due) && dayWib(due) < dayWib(nowMs)
}

/** Baris yang masih berjalan (bukan Done/Cancel) dan deadline-nya sudah lewat. */
export function overdueCount(rows: readonly DeadlineRow[], nowMs: number): number {
  return rows.filter((row) => {
    const status = normalizeStatus(row.statusUsulan)
    if (status === 'Done' || status === 'Cancel') return false
    return isPastDeadline(row.deadlineUsulan, nowMs)
  }).length
}

/** Request yang belum Done/Cancel, diurut dari deadline terdekat (yang sudah lewat paling atas). */
export function upcomingDeadlines<T extends DeadlineRow>(rows: readonly T[], limit = 5): T[] {
  const dueOf = (row: T) => (row.deadlineUsulan ? new Date(row.deadlineUsulan).getTime() : NaN)
  return rows
    .filter((row) => {
      const status = normalizeStatus(row.statusUsulan)
      return status !== 'Done' && status !== 'Cancel' && Number.isFinite(dueOf(row))
    })
    .sort((a, b) => dueOf(a) - dueOf(b))
    .slice(0, limit)
}

const MONTH_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

/** Jumlah SPH per bulan (WIB) untuk Januari–Desember tahun `now`; bulan tanpa data tetap tampil (0). */
export function sphPerMonth(dates: ReadonlyArray<string | Date | null | undefined>, now: Date) {
  const wib = (d: Date) => new Date(d.getTime() + 7 * 3_600_000)
  const year = wib(now).getUTCFullYear()
  const counts = MONTH_ID.map((label) => ({ label, total: 0 }))
  for (const value of dates) {
    const date = value ? new Date(value) : null
    if (!date || Number.isNaN(date.getTime())) continue
    const local = wib(date)
    if (local.getUTCFullYear() === year) counts[local.getUTCMonth()].total += 1
  }
  return counts
}

/** Jumlah request per KLPD pada tahun berjalan (WIB); KLPD di luar `top` teratas digabung ke "Lainnya". */
export function klpdThisYear(
  rows: ReadonlyArray<{ klpd?: string | null; tanggalSubmit?: string | null; updatedAt?: string | null }>,
  now: Date,
  top = 5,
) {
  const wibYear = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).getUTCFullYear()
  const year = wibYear(now)
  const counts = new Map<string, number>()
  for (const row of rows) {
    const date = new Date(row.tanggalSubmit ?? row.updatedAt ?? '')
    if (Number.isNaN(date.getTime()) || wibYear(date) !== year) continue
    const name = row.klpd?.trim() || 'Tanpa KLPD'
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const sorted = [...counts].map(([label, total]) => ({ label, total })).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label))
  const rest = sorted.slice(top).reduce((sum, d) => sum + d.total, 0)
  return rest ? [...sorted.slice(0, top), { label: 'Lainnya', total: rest }] : sorted
}

const yearWib = (d: Date) => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric' }).format(d))

/** Jumlah baris per nama sales yang dibuat pada `year` (WIB), terbanyak dulu; di luar `top` teratas digabung ke "Lainnya". */
export function salesContribution(
  rows: ReadonlyArray<{ name?: string | null; date?: string | null }>,
  year: number,
  top = 5,
): { label: string; total: number }[] {
  const counts = new Map<string, number>()
  for (const { name, date } of rows) {
    const d = date ? new Date(date) : null
    if (!d || Number.isNaN(d.getTime()) || yearWib(d) !== year) continue
    const key = name?.trim() || 'Tanpa nama'
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const sorted = [...counts].map(([label, total]) => ({ label, total })).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, 'id'))
  const rest = sorted.slice(top).reduce((sum, d) => sum + d.total, 0)
  return rest ? [...sorted.slice(0, top), { label: 'Lainnya', total: rest }] : sorted
}
