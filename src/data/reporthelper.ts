const rawData: {
  nama_leader: string
  nama_sales: string
  status: string
  active_date: Date
  inactive_date: Date
  target_visit: string
  realisasi_visit: string
  target_revenue: string
  realisasi_revenue: string
}[] = [
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Arie Muhamad Fajar', status: 'Active', active_date: new Date('03-03-2021'), inactive_date: new Date(''), target_visit: '714', realisasi_visit: '466', target_revenue: '5000000000', realisasi_revenue: '593420240' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Beffry Rizkana', status: 'Active', active_date: new Date('02-06-2025'), inactive_date: new Date(''), target_visit: '1736', realisasi_visit: '932', target_revenue: '6000000000', realisasi_revenue: '554406780' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Denden Permana', status: 'Inactive', active_date: new Date(''), inactive_date: new Date(''), target_visit: '777', realisasi_visit: '540', target_revenue: '0', realisasi_revenue: '0' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Ema Dwi Jayanti', status: 'Active', active_date: new Date(''), inactive_date: new Date(''), target_visit: '1736', realisasi_visit: '491', target_revenue: '3000000000', realisasi_revenue: '792300998' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Ferrie Ferdinal', status: 'Active', active_date: new Date('26-01-2026'), inactive_date: new Date(''), target_visit: '1560', realisasi_visit: '900', target_revenue: '2000000000', realisasi_revenue: '1659800000' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Toni Ramdan', status: 'Active', active_date: new Date('16-11-2025'), inactive_date: new Date(''), target_visit: '1736', realisasi_visit: '1030', target_revenue: '3000000000', realisasi_revenue: '928289594' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Eva Tamika', status: 'Inactive', active_date: new Date(''), inactive_date: new Date(''), target_visit: '384', realisasi_visit: '374', target_revenue: '2000000000', realisasi_revenue: '0' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'M. Arif Anderson', status: 'Inactive', active_date: new Date(''), inactive_date: new Date(''), target_visit: '273', realisasi_visit: '282', target_revenue: '5000000000', realisasi_revenue: '0' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Hery Nugraha', status: 'Active', active_date: new Date('15-06-2024'), inactive_date: new Date(''), target_visit: '1736', realisasi_visit: '808', target_revenue: '5000000000', realisasi_revenue: '1268219417' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Hendri', status: 'Active', active_date: new Date('01-05-2024'), inactive_date: new Date(''), target_visit: '1736', realisasi_visit: '284', target_revenue: '0', realisasi_revenue: '164672980' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Mugi Khairul', status: 'Active', active_date: new Date('06-04-2026'), inactive_date: new Date(''), target_visit: '1267', realisasi_visit: '736', target_revenue: '3000000000', realisasi_revenue: '195515001' },
  { nama_leader: 'Arie Muhamad Fajar', nama_sales: 'Meiliany Anggraini', status: 'Active', active_date: new Date('13-07-2026'), inactive_date: new Date(''), target_visit: '800', realisasi_visit: '217', target_revenue: '5000000000', realisasi_revenue: '200939903' },
]

export type TargetData = {
    nama_leader: string
    nama_sales: string
    status: string
    active_date: Date
    inactive_date: Date
    target_visit: string
    realisasi_visit: string
    target_revenue: string
    realisasi_revenue: string
}

export const listTargetData: TargetData[] = rawData

export const targetSummary = {
  visit_realisasi: '7060',
  visit_target: '14534',
  target_revenue: '36000000000',
  realisasi_revenue: '22357964913',
}

export function getTargetOptions() {
    return [
        { value: '', label: '--Pilih Leader--'},
        ...Array.from(new Set(rawData.map((w) => w.nama_leader)))
        .sort()
        .map((s) => ({ value: s, label: s }))
    ]
}

export function getSalesOptions(selectedLeader: string) {
    const filtered = selectedLeader
    ? rawData.filter((w) => w.nama_leader === selectedLeader)
    : rawData
    return [
        { value: '', label: '--Pilih Sales--'},
        ...filtered.map((w) => ({
            value: w.nama_sales,
            label: w.nama_sales,
        }))
    ]
}

export function getStatusOptions(selectedLeader: string, selectedSales: string) {
    const filtered = selectedLeader && selectedSales
        ? rawData.filter((w) => w.nama_leader === selectedLeader && w.nama_sales === selectedSales)
        : []
    return [
        { value: '', label: '--Pilih Status--' },
        ...filtered.map((w) => ({ value: w.status, label: w.status }))
    ]
}

export function getActiveDate(selectedLeader: string, selectedSales: string, selectedStatus: string) {
    const filtered = selectedLeader && selectedSales && selectedStatus
        ? rawData.filter((w) => w.nama_leader === selectedLeader && w.nama_sales === selectedSales && w.status === selectedStatus)
        : []
    return filtered.map((w) => ({
        active_date: w.active_date,
        inactive_date: w.inactive_date
    }))
}

export function getActiveInactiveDateOptions(selectedLeader: string, selectedSales: string, selectedStatus: string) {
    const filtered = selectedLeader && selectedSales && selectedStatus
        ? rawData.filter((w) => w.nama_leader === selectedLeader && w.nama_sales === selectedSales && w.status === selectedStatus)
        : []
    return filtered.map((w) => ({
        active_date: w.active_date,
        inactive_date: w.inactive_date
    }))
}

export function getTargetRealisasi(selectedLeader: string, selectedSales: string, selectedStatus: string) {
    const filtered = selectedLeader && selectedSales && selectedStatus
        ? rawData.filter((w) => w.nama_leader === selectedLeader && w.nama_sales === selectedSales && w.status === selectedStatus)
        : []
    return filtered.map((w) => ({
        target_revenue: w.target_revenue,
        realisasi_revenue: w.realisasi_revenue
    }))
}

export function getTargetRealisasiOptions(selectedLeader: string, selectedSales: string, selectedStatus: string) {
    const filtered = selectedLeader && selectedSales && selectedStatus
        ? rawData.filter((w) => w.nama_leader === selectedLeader && w.nama_sales === selectedSales && w.status === selectedStatus)
        : []
    return filtered.map((w) => ({
        target_revenue: w.target_revenue,
        realisasi_revenue: w.realisasi_revenue
    }))
}
