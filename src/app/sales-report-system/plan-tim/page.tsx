'use client'

import SearchableSelect from '@/components/ui/SearchableSelect'
import { useState, Suspense } from 'react'
import { useRouter } from 'next/navigation'
import { Clock, Notebook, Save, Target } from 'lucide-react'
import { validateFormFieldsPlan } from '@/utils/formValidationPlan'
import { generatePlanTimCode } from '@/utils/planTimCode'
import { getPlanTimPeriodConfig } from '@/utils/planTimPeriod'
import {
  createInitialPlanTimSalesTargets,
  sumPlanTimSalesTargets,
} from '@/utils/planTimSales'
import { listTargetData, targetSummary } from '@/data/reporthelper'

function PlanTimContent() {
  const [period, setPeriod] = useState('')
  const [periodOf, setPeriodOf] = useState('')
  const [month, setMonth] = useState('')
  const [year, setYear] = useState('')
  const leaderName =
    listTargetData.find((row) => row.status === 'Active')?.nama_leader ??
    'Arie Muhamad Fajar'
  const [salesTargets, setSalesTargets] = useState(
    createInitialPlanTimSalesTargets,
  )
  const [note, setNote] = useState('')
  const router = useRouter()
  const periodConfig = getPlanTimPeriodConfig(period)
  const salesTotals = sumPlanTimSalesTargets(salesTargets)
  const targetRows = listTargetData.filter(
    (row) => row.nama_leader === leaderName,
  )

  const handlePeriodChange = (value: string) => {
    const config = getPlanTimPeriodConfig(value)
    setPeriod(value)
    setPeriodOf(config.periodOfValue)
    setMonth(config.monthValue)
  }

  const handleKirim = () => {
    try {
      if (
        salesTargets.length === 0 ||
        salesTargets.some((row) => !row.nama_sales)
      ) {
        alert('Pilih nama sales untuk setiap baris atau hapus baris kosong.')
        return
      }
      const headerError = validateFormFieldsPlan({
        leaderName,
        visit_target: String(salesTotals.visit_target),
        demo_target: String(salesTotals.demo_target),
        revenue: String(salesTotals.revenue),
        sph_target: String(salesTotals.sph_target),
      })
      if (headerError) {
        alert(headerError.message)
        return
      }
      if (![period, periodOf, month, year].every((value) => value.trim())) {
        alert('Periode, Periode Ke, Bulan, dan Tahun wajib dipilih.')
        return
      }

      const payload = {
        code_submit: generatePlanTimCode({
          leaderName,
          period,
          periodOf,
          month,
          year,
        }),
        leaderName: leaderName.trim(),
        note: note.trim(),
        period,
        periodOf,
        month,
        year,
        total_active_sales: String(salesTargets.length),
        visit_target: String(salesTotals.visit_target),
        demo_target: String(salesTotals.demo_target),
        sph_target: String(salesTotals.sph_target),
        sph_deal_target: String(salesTotals.sph_deal_target),
        revenue: String(salesTotals.revenue),
        sales_targets: salesTargets.map(
          ({
            nama_sales,
            visit_target,
            demo_target,
            sph_target,
            sph_deal_target,
            revenue,
            note,
          }) => ({
            nama_sales,
            visit_target,
            demo_target,
            sph_target,
            sph_deal_target,
            revenue,
            note,
          }),
        ),
      }
      sessionStorage.setItem('sales-report-plan-tim-draft', JSON.stringify(payload))
      alert('Data Plan Tim disimpan sementara. Lengkapi Plan Visit untuk mengirim semuanya.')
      router.push('/sales-report-system/plan-visit')
    } catch (error) {
      console.error('Error saving Plan Tim draft:', error)
      alert('Gagal menyimpan data Plan Tim sementara di browser.')
    }
  }

  return (
    <div className='min-h-screen bg-blue-50 px-4 py-6 md:px-6'>
      <div className='mx-auto max-w-[1500px]'>
        <div className='mb-4 flex flex-col gap-3 rounded-xl border border-slate-100 bg-white px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between'>
          <div>
            <h1 className='text-2xl font-extrabold text-slate-900'>
              Form Submit Plan Sales
            </h1>
            <p className='mt-1 text-sm font-medium text-slate-500'>
              Isi rencana penjualan tim untuk periode yang dipilih
            </p>
          </div>
          <button
            type='button'
            onClick={() =>
              setSalesTargets(createInitialPlanTimSalesTargets())
            }
            className='inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-700'
          >
            Muat Target Sales
          </button>
        </div>
        <div className='space-y-4'>
          <section className='rounded-xl bg-white p-5 shadow-sm ring-1 ring-black/5 md:p-6'>
            <div className='flex items-center gap-3 mb-6'>
              <Clock
                className='text-white bg-blue-600 rounded-2xl p-1 px-2'
                size={38}
              />
              <div className='flex flex-col'>
                <h2 className='text-xl font-bold text-gray-700'>Periode</h2>
                <p className='text-sm font-medium text-gray-500'>
                  Data Periode , Bulan , Tahun
                </p>
              </div>
            </div>
            <div className='gap-3 grid grid-cols-1 md:grid-cols-2'>
              <div className='relative mt-2'>
                <label className='text-sm font-medium text-gray-700'>
                  Periode
                </label>
                <SearchableSelect
                  value={period}
                  onChange={handlePeriodChange}
                  options={[
                    { value: '', label: '-- Pilih --' },
                    { value: 'Bulanan', label: 'Bulanan' },
                    { value: 'Mingguan', label: 'Mingguan' },
                    { value: 'Triwulan', label: 'Triwulan' },
                    { value: 'Kuartal', label: 'Kuartal' },
                  ]}
                />
              </div>
              <div className='relative mt-2'>
                <label className='text-sm font-medium text-gray-700'>
                  Periode Ke
                </label>
                <SearchableSelect
                  value={periodOf}
                  onChange={(val: string) => setPeriodOf(val)}
                  options={periodConfig.periodOfOptions}
                  isDisabled={periodConfig.periodOfDisabled}
                />
              </div>
              <div className='relative mt-2'>
                <label className='text-sm font-medium text-gray-700'>
                  Bulan
                </label>
                <SearchableSelect
                  value={month}
                  onChange={(val: string) => setMonth(val)}
                  isDisabled={periodConfig.monthDisabled}
                  options={[
                    { value: '', label: '-- Pilih --' },
                    { value: 'January', label: 'January' },
                    { value: 'February', label: 'February' },
                    { value: 'March', label: 'March' },
                    { value: 'April', label: 'April' },
                    { value: 'May', label: 'May' },
                    { value: 'June', label: 'June' },
                    { value: 'July', label: 'July' },
                    { value: 'August', label: 'August' },
                    { value: 'September', label: 'September' },
                    { value: 'October', label: 'October' },
                    { value: 'November', label: 'November' },
                    { value: 'December', label: 'December' },
                  ]}
                />
              </div>
              <div className='relative mt-2'>
                <label className='text-sm font-medium text-gray-700'>
                  Tahun
                </label>
                <SearchableSelect
                  value={year}
                  onChange={(val: string) => setYear(val)}
                  options={[
                    { value: '', label: '-- Pilih --' },
                    { value: '2026', label: '2026' },
                    { value: '2027', label: '2027' },
                    { value: '2028', label: '2028' },
                  ]}
                />
              </div>
            </div>
          </section>
          <section className='rounded-xl bg-white p-5 shadow-sm ring-1 ring-black/5 md:p-6'>
            <div className='flex items-center gap-3 mb-6'>
              <Target
                className='text-white bg-blue-600 rounded-2xl p-1 px-2'
                size={38}
              />
              <div className='flex flex-col'>
                <h3 className='text-lg font-bold text-gray-900'>Target</h3>
                <p className='text-sm text-gray-500'>
                  Visit, Demo, SPH, SPH Deal, Revenue
                </p>
              </div>
            </div>
            <div className='mb-4 grid grid-cols-1 gap-4 md:grid-cols-2'>
              <div className='flex min-h-28 items-center gap-4 rounded-xl border border-blue-200 bg-blue-50/40 px-5 py-5'>
                <div className='flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-500 text-white'>
                  <Target size={24} />
                </div>
                <div>
                  <p className='text-xs font-bold uppercase text-slate-700'>Total Visit Tim (YTD)</p>
                  <p className='mt-1 text-2xl font-extrabold text-blue-600'>
                    {Number(targetSummary.visit_realisasi).toLocaleString('id-ID')}
                    <span className='ml-2 text-sm font-bold text-slate-400'>
                      / {Number(targetSummary.visit_target).toLocaleString('id-ID')} ({Math.round(Number(targetSummary.visit_realisasi) / Number(targetSummary.visit_target) * 100)}%)
                    </span>
                  </p>
                </div>
              </div>
              <div className='flex min-h-28 items-center gap-4 rounded-xl border border-emerald-200 bg-emerald-50/40 px-5 py-5'>
                <div className='flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white'>
                  <span className='text-xl font-bold'>$</span>
                </div>
                <div>
                  <p className='text-xs font-bold uppercase text-slate-700'>Total Revenue Tim (YTD)</p>
                  <p className='mt-1 text-2xl font-extrabold text-slate-900'>
                    Rp {Number(targetSummary.realisasi_revenue).toLocaleString('id-ID')}
                    <span className='ml-2 text-sm font-bold text-orange-500'>
                      ({Math.round(Number(targetSummary.realisasi_revenue) / Number(targetSummary.target_revenue) * 100)}%)
                    </span>
                  </p>
                  <p className='mt-1 text-xs font-semibold text-emerald-600'>
                    Target: Rp {Number(targetSummary.target_revenue).toLocaleString('id-ID')}
                  </p>
                </div>
              </div>
            </div>
            <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'>
              {targetRows.map((row, index) => {
                const visitTarget = Number(row.target_visit) || 0
                const visitReal = Number(row.realisasi_visit) || 0
                const revenueTarget = Number(row.target_revenue) || 0
                const revenueReal = Number(row.realisasi_revenue) || 0
                const visitPercent = visitTarget ? Math.round(visitReal / visitTarget * 100) : 0
                const revenuePercent = revenueTarget ? Math.round(revenueReal / revenueTarget * 100) : 0
                return (
                  <article key={`${row.nama_sales}-${index}`} className='rounded-xl border border-slate-200 bg-white px-3 py-3'>
                    <div className='mb-3 flex items-start justify-between gap-2 border-b border-dashed border-slate-200 pb-2'>
                      <p className='text-xs font-bold leading-5 text-slate-800'>
                        {index + 1}. <span className='ml-1'>{row.nama_sales}</span>
                      </p>
                      <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-bold ${row.status === 'Active' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'}`}>
                        {row.status}
                      </span>
                    </div>
                    <div className='grid grid-cols-2 gap-2'>
                      <div className='rounded-md bg-slate-50 px-2 py-2'>
                        <p className='text-[9px] font-bold uppercase text-slate-600'>Visit</p>
                        <p className='mt-1 text-xs font-bold text-slate-800'>
                          {visitReal} <span className='text-blue-600'>/ {visitTarget} ({visitPercent}%)</span>
                        </p>
                        <div className='mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200'>
                          <div className='h-full bg-blue-500' style={{ width: `${Math.min(visitPercent, 100)}%` }} />
                        </div>
                      </div>
                      <div className='rounded-md bg-slate-50 px-2 py-2'>
                        <p className='text-[9px] font-bold uppercase text-slate-600'>Revenue</p>
                        <p className='mt-1 text-[11px] font-bold leading-4 text-slate-800'>
                          Rp {revenueReal.toLocaleString('id-ID')} <span className='font-normal text-slate-500'>/ Rp</span>
                        </p>
                        <p className='mt-1 text-[10px] text-slate-600'>
                          {revenueTarget ? `Rp ${revenueTarget.toLocaleString('id-ID')} (${revenuePercent}%)` : '0 / Rp'}
                        </p>
                        <div className='mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200'>
                          <div className='h-full bg-emerald-500' style={{ width: `${Math.min(revenuePercent, 100)}%` }} />
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
          <section className='rounded-xl bg-white p-5 shadow-sm ring-1 ring-black/5 md:p-6'>
            <div className='flex items-center gap-3 mb-6'>
              <Notebook
                size={38}
                className='text-white bg-blue-600 rounded-2xl p-1 px-2'
              />
              <div className='flex flex-col'>
                <h2 className='text-xl font-bold text-gray-800'>Catatan Tim</h2>
                <p className='text-sm font-medium text-gray-500'>
                  Keterangan Tambahan (Opsional)
                </p>
              </div>
            </div>
            <label className='mb-2 block text-sm font-medium text-gray-700'>
              Catatan
            </label>
            <input
              type='text'
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder='Tulis catatan (opsional)'
              className='h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200'
            />
          </section>
          <div className='mt-6'>
            <div className='flex items-center justify-center gap-4 mb-6'>
              <button
                onClick={handleKirim}
                className='flex h-10 items-center justify-center gap-2 cursor-pointer rounded-lg bg-blue-600 px-5 text-sm font-bold text-white shadow-sm ring-1 ring-inset ring-blue-700 hover:bg-blue-700 transition-all'
              >
                <Save className='h-5 w-5' /> Save
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function PlanTimPage() {
  return (
    <Suspense fallback={<div className='p-8 text-center'>Loading...</div>}>
      <PlanTimContent />
    </Suspense>
  )
}
