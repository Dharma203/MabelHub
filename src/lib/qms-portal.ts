import { EPROC_STATUSES, normalizeStatus, type EProcStatus } from '@/lib/e-procurement-status'

/** Bentuk minimal baris daftar request untuk ringkasan portal sales/leader. */
export type PortalRow = { statusUsulan?: string | null }

export type StatusSummary = { total: number } & Record<EProcStatus, number>

/** Hitung baris per status (status kosong = Masuk; nilai lama seperti "Proses" ikut Drafting). */
export function summarizeByStatus(rows: readonly PortalRow[]): StatusSummary {
  const summary = { total: rows.length } as StatusSummary
  for (const status of EPROC_STATUSES) summary[status] = 0
  for (const row of rows) {
    const raw = normalizeStatus(row.statusUsulan)
    const key = raw === 'Proses' ? 'Drafting' : raw
    if ((EPROC_STATUSES as readonly string[]).includes(key)) {
      summary[key as EProcStatus] += 1
    }
  }
  return summary
}

/** Request yang menunggu keputusan leader: masih berjalan, belum Done/Cancel. */
export function pendingApproval(summary: StatusSummary): number {
  return summary.total - summary.Done - summary.Cancel
}

export type DeadlineRow = PortalRow & { deadlineUsulan?: string | null }

/** Baris yang masih berjalan (bukan Done/Cancel) dan deadline-nya sudah lewat. */
export function overdueCount(rows: readonly DeadlineRow[], nowMs: number): number {
  return rows.filter((row) => {
    const status = normalizeStatus(row.statusUsulan)
    if (status === 'Done' || status === 'Cancel') return false
    const due = row.deadlineUsulan ? new Date(row.deadlineUsulan).getTime() : NaN
    return Number.isFinite(due) && due < nowMs
  }).length
}
