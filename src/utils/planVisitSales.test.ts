import {
  createInitialPlanVisitsSalesTargets,
  normalizePlanVisitSales,
  planVisitSalesNames,
} from '@/utils/planVisitSales'
import { planTimSalesNames } from '@/utils/planTimSales'

it('uses the same active sales names as plan targets', () => {
  expect(planVisitSalesNames).toEqual(planTimSalesNames)
  expect(createInitialPlanVisitsSalesTargets()).toHaveLength(12)
})

it('normalizes valid visit rows and rejects incomplete entries', () => {
  const entry = {
    nama_sales: 'Arie Muhamad Fajar',
    segmentasi: 'B2G-R1',
    tipe_visit: 'Visit',
    nama_perusahaan: 'PT Contoh',
    note: '',
  }

  expect(
    normalizePlanVisitSales([
      {
        ...entry,
        nama_perusahaan: ' PT Contoh ',
        note: ' Follow up ',
      },
    ]),
  ).toEqual([
    {
      nama_sales: 'Arie Muhamad Fajar',
      segmentasi: 'B2G-R1',
      tipe_visit: 'Visit',
      nama_perusahaan: 'PT Contoh',
      note: 'Follow up',
    },
  ])

  expect(
    normalizePlanVisitSales([
      {
        nama_sales: 'Arie Muhamad Fajar',
        segmentasi: 'B2G-R1',
        tipe_visit: 'Visit',
        nama_perusahaan: '',
        note: '',
      },
    ]),
  ).toBeNull()

  expect(normalizePlanVisitSales([entry, entry])).toHaveLength(2)
  expect(
    normalizePlanVisitSales(Array(10).fill(entry), [entry.nama_sales]),
  ).toHaveLength(10)

  const addedSales = [
    { ...entry, nama_sales: 'Hendri' },
    { ...entry, nama_sales: 'Meiliany Anggraini' },
  ]
  expect(normalizePlanVisitSales(addedSales)).toHaveLength(2)
  expect(normalizePlanVisitSales(addedSales, ['Hendri'])).toBeNull()
})
