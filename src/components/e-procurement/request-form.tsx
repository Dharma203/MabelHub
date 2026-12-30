'use client'

import { isLeaderRole } from "@/lib/roles";
import { ImageIcon, ImagePlus } from 'lucide-react'
import Link from 'next/link'
import React, { useCallback, useMemo, useState, useEffect, useRef } from 'react'

import { useSession } from '@/components/session/SessionProvider'
import { loadXLSX } from '@/lib/xlsx-loader'
import SearchableSelect from '@/components/ui/SearchableSelect'
import { Toast } from '@/components/Toast'
import { Textarea } from '@/components/ui/textarea'
import {
  CATALOG_MAIN_LABEL,
  categoryLabel,
  SPECIALIST_CATEGORIES,
  type SpecialistCategory,
} from '@/lib/roles'
import {
  isSwastaKlpd,
  parseQuotationRows,
  splitSwastaKlpd,
  isValidStatusRing,
  MAX_BRAND_PHOTO_BYTES,
  newPhotoId,
  photoKeyOf,
  requestFieldErrors,
  requestorFieldsForKlpd,
  mainProductGroupOf,
  NO_SUBCATEGORY,
  subcategoriesForMainProductGroup,
  type MainProductGroup,
  catalogProductToItemFields,
  penyediaForBendera,
  subcategoriesForGroup,
  type SubCategoryMapping,
  validateBrandPhotos,
  incompleteProductMessage,
} from '@/lib/eproc-product-fields'
import { ProductPhotoThumb } from '@/components/ui/product-photo-thumb'
import { CatalogCardPicker, type PickerProduct } from '@/components/e-procurement/catalog-card-picker'
import { catalogPhotoKeyOf, catalogThumbUrl, isPlaceholderPhoto } from '@/lib/katalog-photos'
import { catalogPrice, toCatalogInfo } from '@/lib/sales-proposal'
import {
  activeSalesSegment,
  priceLabelForSalesSegment,
  priceModeForSalesSegment,
  segmentForKlpd,
  type SalesSegment,
} from '@/lib/sales-segment'
import { ThousandsInput } from '@/components/ui/thousands-input'
import {
  preparePhoto,
  uploadPhoto,
  type PendingPhoto,
} from '@/lib/eproc-photo-client'

type TeamMember = {
  userId: string
  fullName: string
  username: string
  role: string
}

type SatuanKerjaOption = {
  _id: string
  institusiKerja: string
  satuanKerja: string
  klpd: string
  ring?: string
}

type EntitySuggestion = {
  institusiKerja?: string
  namaEntitas?: string
}

/** Tanda wajib di Form Quotation (QMS). */
const Req = ({ on }: { on: boolean }) =>
  on ? <span className='text-red-500'> *</span> : null

/** Pesan merah di bawah kolom. */
const FieldError = ({ message }: { message?: string }) =>
  message ? <p className='mt-1 text-xs font-semibold text-red-600'>{message}</p> : null

type ProductItem = {
  /** Kunci foto milik barang ini. */
  fotoId?: string
  /** Nama produk katalog; dipakai di surat penawaran. */
  namaProduk?: string
  id: string
  merek: string
  kategori: SpecialistCategory | ''
  subKategori: string
  klpd?: string
  qty: number
  spesifikasi: string
  paguPerItem: number | ''
  hargaTayang: number | ''
  linkInaproc: string
  linkEcom: string
}

function cn(...s: Array<string | false | null | undefined>) {
  return s.filter(Boolean).join(' ')
}

function pickArray(json: any) {
  if (Array.isArray(json?.data)) return json.data
  if (Array.isArray(json?.users)) return json.users
  if (Array.isArray(json?.members)) return json.members
  if (Array.isArray(json)) return json
  return []
}

function displayName(m: {
  fullName?: string
  username?: string
  userId: string
  role?: string
}) {
  const name =
    (m.fullName || '').trim() || (m.username || '').trim() || m.userId
  return m.role ? `${name} • ${m.role}` : name
}

async function apiCreateEProc(payload: any) {
  const res = await fetch('/api/e-procurement/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error ?? 'Gagal kirim request')
  return json?.data
}

async function apiLoadEProc(requestId: string) {
  const res = await fetch(
    `/api/e-procurement/requests/${encodeURIComponent(requestId)}`,
    { cache: 'no-store' },
  )
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error ?? 'Gagal load request')
  return json?.data
}

async function apiUpdateEProc(requestId: string, payload: any) {
  const res = await fetch(
    `/api/e-procurement/requests/${encodeURIComponent(requestId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  )
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error ?? 'Gagal update request')
  return json?.data
}

/** Batas file asli dari kamera, sebelum diperkecil di browser. */
const MAX_SOURCE_PHOTO_BYTES = 15 * 1024 * 1024

/**
 * Form request e-procurement. Dengan `detailId` form menjadi halaman detail: data dimuat dan
 * terkunci sampai tombol "Ubah Data" ditekan; simpan memakai alur revisi (PUT) lalu `onSaved`.
 */
export function EProcurementRequestForm({
  detailId,
  onSaved,
  embedded = false,
  startEditing = false,
  renderActions,
  backHref,
}: {
  detailId?: string
  onSaved?: () => void
  /** Di dalam shell QMS: tanpa padding halaman dan dengan skala judul/tombol QMS. */
  embedded?: boolean
  /** Halaman detail langsung masuk mode revisi bila request masih boleh diubah. */
  startEditing?: boolean
  /** Tombol tambahan di kepala halaman detail. */
  renderActions?: (statusAkhir: string) => React.ReactNode
  /** Tombol Kembali di kanan judul, sebaris dengan aksi lain. */
  backHref?: string
}) {
  const { user, loading: sessionLoading } = useSession()
  const [editing, setEditing] = useState(false)
  const [detailError, setDetailError] = useState('')
  const readOnly = !!detailId && !editing
  // Leader/Admin Sales tidak mengelola harga tayang & link di detail quotation.
  const hideTayang = !!detailId && ['LEADER_SALES', 'ADMIN_SALES'].includes(user?.role ?? '')

  // ✅ assignee options (team members or all users)
  const [assigneeOptions, setAssigneeOptions] = useState<TeamMember[]>([])
  const [assignedToUserId, setAssignedToUserId] = useState('') // "" = self
  const [statusAkhir, setStatusAkhir] = useState('')
  const [statusUsulan, setStatusUsulan] = useState('')
  const [requestor, setRequestor] = useState('')
  const [klpd, setKlpd] = useState('')
  const [klpdSelected, setKlpdSelected] = useState(false)
  const [statusRing, setStatusRing] = useState('')
  const [pemohon, setPemohon] = useState('')
  const [entitySuggestions, setEntitySuggestions] = useState<string[]>([])
  const [showEntitySuggestions, setShowEntitySuggestions] = useState(false)
  const [loadingEntitySuggestions, setLoadingEntitySuggestions] =
    useState(false)
  const [entitySuggestionsError, setEntitySuggestionsError] = useState('')
  const [institusiKerja, setInstitusiKerja] = useState('')
  const [institusiSelected, setInstitusiSelected] = useState(false)
  const [institusiSuggestions, setInstitusiSuggestions] = useState<string[]>([])
  const [showInstitusiSuggestions, setShowInstitusiSuggestions] =
    useState(false)
  const [loadingInstitusiSuggestions, setLoadingInstitusiSuggestions] =
    useState(false)
  const [institusiSuggestionsError, setInstitusiSuggestionsError] = useState('')
  const [satuanKerja, setSatuanKerja] = useState('')
  const [satuanKerjaSelected, setSatuanKerjaSelected] = useState(false)
  const [satuanKerjaSuggestions, setSatuanKerjaSuggestions] = useState<
    SatuanKerjaOption[]
  >([])
  const [showSatuanKerjaSuggestions, setShowSatuanKerjaSuggestions] =
    useState(false)
  const [loadingSatuanKerjaSuggestions, setLoadingSatuanKerjaSuggestions] =
    useState(false)
  const [satuanKerjaSuggestionsError, setSatuanKerjaSuggestionsError] =
    useState('')
  const [deadline, setDeadline] = useState<string>('')
  const [toast, setToast] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [notice, setNotice] = useState<{ id: number; message: string; tone?: 'success' } | null>(null)
  // id baru tiap panggilan: toast muncul lagi walau pesannya sama.
  const showNotice = (message: string) => setNotice((previous) => ({ id: (previous?.id ?? 0) + 1, message }))
  const showSuccess = (message: string) => setNotice((previous) => ({ id: (previous?.id ?? 0) + 1, message, tone: 'success' }))
  // Stabil, supaya timer toast tidak diulang setiap form dirender ulang.
  const clearNotice = useCallback(() => setNotice(null), [])

  const deadlineWarning = useMemo(() => {
    if (!deadline) return null
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const dlDate = new Date(deadline)
    dlDate.setHours(0, 0, 0, 0)
    if (isNaN(dlDate.getTime())) return null
    const diffTime = dlDate.getTime() - today.getTime()
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
    if (diffDays < (embedded ? 0 : 3)) {
      return embedded
        ? 'Deadline usulan tidak boleh sebelum hari ini.'
        : 'Deadline usulan minimal 3 hari dari hari ini.'
    }
    return null
  }, [deadline, embedded])
  const [lokasi, setLokasi] = useState<string[]>([])
  const [catatanHeader, setCatatanHeader] = useState('')
  const [bendera, setBendera] = useState('')

  // Parameter API
  const [paramLokasi, setParamLokasi] = useState<string[]>([])
  // Request lama tersimpan huruf kapital; tampilkan sebagai nama berformat dari daftar lokasi.
  const lokasiValue = paramLokasi.find((l) => l.toLowerCase() === (lokasi[0] ?? '').toLowerCase()) ?? lokasi[0] ?? ''
  const [paramBendera, setParamBendera] = useState<string[]>([])
  const [categoryMappings, setCategoryMappings] = useState<
    SubCategoryMapping[]
  >([])
  const [categoryMappingsError, setCategoryMappingsError] = useState('')
  useEffect(() => {
    fetch('/api/parameters')
      .then((res) => res.json())
      .then((json) => {
        const d = json?.data
        if (d) {
          setParamBendera(d.perusahaan || [])
        }
      })
      .catch(() => {})
    // Lokasi dari API yang sama dengan SPH Mandiri (nama sudah berformat benar), bukan parameter huruf kapital.
    fetch('/api/locations')
      .then((res) => res.json())
      .then((json) => {
        if (Array.isArray(json?.data)) {
          setParamLokasi(json.data.map((l: { label: string }) => l.label))
        }
      })
      .catch(() => {})
  }, [])
  useEffect(() => {
    fetch('/api/category-mappings/options', { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}))
        if (!res.ok)
          throw new Error(json?.error ?? 'Gagal memuat sub-kategori.')
        setCategoryMappings(Array.isArray(json?.data) ? json.data : [])
      })
      .catch((error) => {
        setCategoryMappings([])
        setCategoryMappingsError(error?.message ?? 'Gagal memuat sub-kategori.')
      })
  }, [])

  // Merek Form Quotation dipilih dari katalog produk.
  const [brands, setBrands] = useState<string[]>([])
  useEffect(() => {
    if (!embedded) return
    fetch('/api/katalog-produk?limit=1', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => setBrands(json?.availableBrands ?? []))
      .catch(() => {})
  }, [embedded])

  // Kategori bawaan plus kategori tambahan yang sudah punya sub-kategori.
  const categoryOptions = [
    ...new Set<string>([
      ...SPECIALIST_CATEGORIES,
      ...categoryMappings.map((m) => m.group),
    ]),
  ]

  // ===== ID info (footer) =====
  const [infoId, setInfoId] = useState('REQ-')
  // Revisi hanya selama request belum diambil admin (server menolak selebihnya).
  const canRevise = infoId !== 'REQ-' && ['', 'masuk'].includes(statusUsulan.trim().toLowerCase())
  useEffect(() => {
    if (startEditing && detailId && canRevise) setEditing(true)
  }, [startEditing, detailId, canRevise])

  // Pilihan "Main Product"/"Lainnya" hanya tampilan; yang tersimpan tetap satu kategori.
  const [mainGroups, setMainGroups] = useState<Record<string, MainProductGroup>>({})
  const MAIN_KEY = 'MAIN_PRODUCT_DAN_LAINNYA'

  // ===== Products state =====
  const [items, setItems] = useState<ProductItem[]>([
    {
      id: '1',
      merek: '',
      kategori: '',
      subKategori: '',
      qty: 1,
      spesifikasi: '',
      paguPerItem: '',
      hargaTayang: '',
      linkInaproc: '',
      linkEcom: '',
    },
  ])
  const [brandPhotos, setBrandPhotos] = useState<Record<string, string>>({})
  const [brandThumbs, setBrandThumbs] = useState<Record<string, string>>({})
  /** Foto yang baru dipilih; diunggah saat request dikirim. */
  const [pendingPhotos, setPendingPhotos] = useState<
    Record<string, PendingPhoto>
  >({})
  const [isKlpdSuggestionsOpen, setIsKlpdSuggestionsOpen] = useState(false)
  const [klpdSuggestions, setKlpdSuggestions] = useState<string[]>([])
  const [loadingKlpdSuggestions, setLoadingKlpdSuggestions] = useState(false)
  const klpdRequestSequence = useRef(0)
  const entityRequestSequence = useRef(0)
  const institusiRequestSequence = useRef(0)
  const satuanKerjaRequestSequence = useRef(0)

  const isSwastaSelected = klpdSelected && isSwastaKlpd(klpd)

  const totalProduk = useMemo(() => items.length, [items])

  // ===== Modal state =====
  const [openRevisi, setOpenRevisi] = useState(false)
  const [openUpload, setOpenUpload] = useState(false)
  const [revisiId, setRevisiId] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const canPickAssignee =
    isLeaderRole(user?.role) ||
    user?.role === 'SUPERADMIN' ||
    user?.role === 'ADMIN' ||
    user?.role === 'ADMIN_SALES'

  // Prefill requestor untuk non-leader/superadmin (dan tetap bisa edit manual)
  useEffect(() => {
    if (sessionLoading) return
    if (!user) return
    const myName =
      (user.fullName || '').trim() || (user.username || '').trim() || ''
    setRequestor((prev) => prev || myName)
  }, [sessionLoading, user])

  // ✅ Load options sesuai role
  useEffect(() => {
    if (!user) return

    ;(async () => {
      try {
        // SALES: no dropdown
        if (user.role === 'SALES') {
          setAssigneeOptions([])
          setAssignedToUserId('')
          return
        }

        // LEADER: team members (sales)
        if (isLeaderRole(user.role)) {
          const res = await fetch('/api/teams/me/members', {
            cache: 'no-store',
          })
          const j = await res.json().catch(() => ({}))
          const arr = pickArray(j)

          const sales = arr
            .map((m: any) => ({
              userId: String(m.userId || m._id || ''),
              fullName: m.fullName ? String(m.fullName) : '',
              username: m.username ? String(m.username) : '',
              role: String(m.role || 'SALES'),
            }))
            .filter((m: TeamMember) => m.userId && m.role === 'SALES')

          setAssigneeOptions(sales)
          setAssignedToUserId('') // default self
          return
        }

        // SUPERADMIN/ADMIN/ADMIN_SALES: all sales + leader
        if (
          user.role === 'SUPERADMIN' ||
          user.role === 'ADMIN' ||
          user.role === 'ADMIN_SALES'
        ) {
          // /api/users khusus Admin; Admin Sales memakai daftar sales milik usulan.
          const res = await fetch(
            user.role === 'ADMIN_SALES'
              ? '/api/e-procurement/proposals'
              : '/api/users',
            { cache: 'no-store' },
          )
          const j = await res.json().catch(() => ({}))
          const arr =
            user.role === 'ADMIN_SALES' ? (j?.data?.sales ?? []) : pickArray(j)

          const list: TeamMember[] = arr
            .map((u: any) => ({
              userId: String(u._id || u.userId || ''),
              fullName: u.fullName ? String(u.fullName) : '',
              username: u.username ? String(u.username) : '',
              role: String(u.role || ''),
            }))
            .filter(
              (m: TeamMember) =>
                m.userId && (m.role === 'SALES' || isLeaderRole(m.role)),
            )

          setAssigneeOptions(list)
          setAssignedToUserId('') // default self
          return
        }

        setAssigneeOptions([])
        setAssignedToUserId('')
      } catch {
        setAssigneeOptions([])
        setAssignedToUserId('')
      }
    })()
  }, [user])

  // ✅ kalau assignee berubah: set requestor otomatis (biar dokumen kebaca)
  useEffect(() => {
    if (!user) return
    if (!canPickAssignee) return

    const myName =
      (user.fullName || '').trim() || (user.username || '').trim() || ''

    if (!assignedToUserId) {
      // self
      setRequestor(myName)
      return
    }

    const picked = assigneeOptions.find((x) => x.userId === assignedToUserId)
    if (picked)
      setRequestor((picked.fullName || picked.username || '').trim() || myName)
  }, [assignedToUserId, assigneeOptions, user, canPickAssignee])

  const addItem = () => {
    const defaultId = String(
      Date.now() + Math.random().toString(36).substr(2, 5),
    )
    setItems((prev) => [
      ...prev,
      {
        id: defaultId,
        merek: '',
        kategori: '' as const,
        subKategori: '',
        qty: 1,
        spesifikasi: '',
        paguPerItem: 0,
        hargaTayang: 0,
        linkInaproc: '',
        linkEcom: '',
      },
    ])
  }

  // Pilih Produk (katalog): produk yang sama ditambah qty-nya, bukan baris baru.
  const [pickedItems, setPickedItems] = useState<Record<string, string>>({})
  const canPickCatalog =
    embedded && !detailId && ['SALES', 'LEADER_SALES', 'ADMIN_SALES'].includes(user?.role ?? '')
  // Harga katalog mengikuti segmen sales pemilik request (dipetakan di Mapping Segmen Sales).
  const ownerId = (canPickAssignee && assignedToUserId) || user?.userId || ''
  const [ownerSegments, setOwnerSegments] = useState<SalesSegment[]>([])
  useEffect(() => {
    if (!canPickCatalog || !ownerId) return
    let cancelled = false
    fetch(`/api/sales-segment?userId=${encodeURIComponent(ownerId)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) setOwnerSegments(Array.isArray(json?.roleSegmen) ? json.roleSegmen : [])
      })
      .catch(() => {
        if (!cancelled) setOwnerSegments([])
      })
    return () => {
      cancelled = true
    }
  }, [canPickCatalog, ownerId])
  const salesSegment = activeSalesSegment(ownerSegments, segmentForKlpd(klpd) ?? '')
  const priceMode = salesSegment ? priceModeForSalesSegment(salesSegment) : 'srp'
  const priceLabel = salesSegment ? priceLabelForSalesSegment(salesSegment) : ''
  const priceOf = (product: PickerProduct) => catalogPrice(toCatalogInfo(product), priceMode)

  const pickCatalogProduct = (product: PickerProduct) => {
    const rowId = pickedItems[product._id]
    if (rowId && items.some((x) => x.id === rowId)) {
      setItems((prev) =>
        prev.map((x) => (x.id === rowId ? { ...x, qty: x.qty + 1 } : x)),
      )
      return
    }
    const fields = {
      ...catalogProductToItemFields(product, categoryOptions, categoryMappings, bendera),
      hargaTayang: priceOf(product) || ('' as const),
    }
    const id = String(Date.now() + Math.random().toString(36).slice(2, 7))
    const row: ProductItem = {
      id,
      fotoId: newPhotoId(),
      qty: 1,
      paguPerItem: 0,
      linkEcom: '',
      ...fields,
      kategori: fields.kategori as SpecialistCategory | '',
    }
    if (fields.kategori === MAIN_KEY)
      setMainGroups((prev) => ({ ...prev, [id]: fields.mainGroup ?? mainProductGroupOf(fields.subKategori) }))
    setPickedItems((prev) => ({ ...prev, [product._id]: id }))
    void prefillBrandPhoto(product.fotoUtama, row.fotoId!)
    setItems((prev) => {
      const blank = prev.length === 1 && !prev[0].merek && !prev[0].kategori && !prev[0].spesifikasi && !prev[0].hargaTayang
      return blank ? [row] : [...prev, row]
    })
  }
  // Foto katalog di storage dipakai lewat URL yang sama (tanpa unggah ulang); foto lain disalin ke request.
  const prefillBrandPhoto = async (url: string | undefined, key: string) => {
    if (!url || isPlaceholderPhoto(url)) return
    if (catalogPhotoKeyOf(url)) {
      setBrandPhotos((prev) => ({ ...prev, [key]: url }))
      setBrandThumbs((prev) => ({ ...prev, [key]: catalogThumbUrl(url) }))
      return
    }
    try {
      const res = await fetch(url)
      if (!res.ok) return
      const blob = await res.blob()
      const photo = await preparePhoto(new File([blob], 'katalog', { type: blob.type }))
      setPendingPhotos((prev) => (prev[key] ? prev : { ...prev, [key]: photo }))
    } catch {
      // Foto katalog gagal dimuat: foto bisa diunggah manual.
    }
  }
  const pickedCounts = Object.fromEntries(
    Object.entries(pickedItems).flatMap(([pid, rid]) => {
      const row = items.find((x) => x.id === rid)
      return row ? [[pid, row.qty]] : []
    }),
  )

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((x) => x.id !== id))
  }

  const updateItem = <K extends keyof ProductItem>(
    id: string,
    key: K,
    value: ProductItem[K],
  ) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id !== id
          ? it
          : // Ganti merek/kategori berarti bukan produk katalog itu lagi.
            { ...it, [key]: value, ...(['merek', 'kategori', 'subKategori'].includes(key) && it[key] !== value ? { namaProduk: undefined } : {}) },
      ),
    )
  }

  const fetchKlpdSuggestions = async (query: string) => {
    const sequence = ++klpdRequestSequence.current
    setIsKlpdSuggestionsOpen(true)
    setLoadingKlpdSuggestions(true)
    try {
      const params = new URLSearchParams({ q: query, limit: '20' })
      const res = await fetch(`/api/companies/suggest-klpd?${params}`, {
        cache: 'no-store',
      })
      const data = res.ok ? await res.json().catch(() => ({})) : {}
      if (sequence === klpdRequestSequence.current) {
        const found = (data?.items ?? []) as string[]
        setKlpdSuggestions(embedded ? splitSwastaKlpd(found, query) : found)
        setLoadingKlpdSuggestions(false)
      }
    } catch {
      if (sequence === klpdRequestSequence.current) {
        setKlpdSuggestions([])
        setLoadingKlpdSuggestions(false)
      }
    }
  }

  const fetchSwastaEntitySuggestions = async (
    query: string,
    show = true,
  ) => {
    const sequence = ++entityRequestSequence.current
    setShowEntitySuggestions(show)
    setLoadingEntitySuggestions(true)
    setEntitySuggestionsError('')

    try {
      const params = new URLSearchParams({
        ring: 'RING 4',
        q: query,
        limit: '10',
      })
      const res = await fetch(`/api/companies/suggest?${params}`, {
        cache: 'no-store',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok)
        throw new Error(data?.error ?? 'Gagal memuat daftar nama entitas.')
      if (sequence !== entityRequestSequence.current) return

      const suggestions: string[] = Array.isArray(data?.items)
        ? (data.items as EntitySuggestion[])
            .map((item) =>
              (item.namaEntitas || item.institusiKerja || '').trim(),
            )
            .filter(Boolean)
        : []
      setEntitySuggestions(suggestions)
    } catch (error) {
      if (sequence === entityRequestSequence.current) {
        setEntitySuggestions([])
        setEntitySuggestionsError(
          error instanceof Error
            ? error.message
            : 'Gagal memuat daftar nama entitas.',
        )
      }
    } finally {
      if (sequence === entityRequestSequence.current) {
        setLoadingEntitySuggestions(false)
      }
    }
  }

  const fetchInstitusiSuggestions = async (
    selectedKlpd: string,
    query: string,
    preferredInstitution = '',
    show = true,
  ) => {
    if (!selectedKlpd) return
    const sequence = ++institusiRequestSequence.current
    setLoadingInstitusiSuggestions(true)
    setInstitusiSuggestionsError('')
    setShowInstitusiSuggestions(show)
    try {
      const params = new URLSearchParams({
        klpd: selectedKlpd,
        mode: 'institusi',
        q: query,
        limit: '50',
      })
      const res = await fetch(`/api/companies/by-klpd?${params}`, {
        cache: 'no-store',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok)
        throw new Error(data?.error ?? 'Gagal memuat institusi kerja.')
      if (sequence !== institusiRequestSequence.current) return

      const options: string[] = Array.isArray(data?.items)
        ? data.items.filter(
            (item: unknown): item is string => typeof item === 'string',
          )
        : []
      setInstitusiSuggestions(options)
      if (preferredInstitution) {
        const selected = options.find(
          (option) =>
            option.toLowerCase() === preferredInstitution.toLowerCase(),
        )
        if (selected) {
          setInstitusiKerja(selected)
          setInstitusiSelected(true)
        } else {
          setInstitusiKerja('')
          setInstitusiSelected(false)
          setSatuanKerja('')
          setSatuanKerjaSelected(false)
        }
      }
    } catch (error) {
      if (sequence === institusiRequestSequence.current) {
        setInstitusiSuggestions([])
        if (preferredInstitution) {
          setInstitusiKerja('')
          setInstitusiSelected(false)
          setSatuanKerja('')
          setSatuanKerjaSelected(false)
        }
        setInstitusiSuggestionsError(
          error instanceof Error
            ? error.message
            : 'Gagal memuat institusi kerja.',
        )
      }
    } finally {
      if (sequence === institusiRequestSequence.current) {
        setLoadingInstitusiSuggestions(false)
      }
    }
  }

  const fetchSatuanKerjaSuggestions = async (
    selectedKlpd: string,
    institution: string,
    query: string,
    preferredSatuanKerja = '',
    show = true,
  ) => {
    if (!selectedKlpd || !institution) return
    const sequence = ++satuanKerjaRequestSequence.current
    setLoadingSatuanKerjaSuggestions(true)
    setSatuanKerjaSuggestionsError('')
    setShowSatuanKerjaSuggestions(show)
    try {
      const params = new URLSearchParams({
        klpd: selectedKlpd,
        institusi: institution,
        q: query,
        limit: '50',
      })
      const res = await fetch(`/api/companies/by-klpd?${params}`, {
        cache: 'no-store',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error ?? 'Gagal memuat satuan kerja.')
      if (sequence !== satuanKerjaRequestSequence.current) return

      const options = Array.isArray(data?.items)
        ? (data.items as SatuanKerjaOption[])
        : []
      setSatuanKerjaSuggestions(options)
      if (preferredSatuanKerja) {
        const selected = options.find(
          (option) =>
            option.satuanKerja.toLowerCase() ===
            preferredSatuanKerja.toLowerCase(),
        )
        if (selected) {
          setSatuanKerja(selected.satuanKerja)
          setSatuanKerjaSelected(true)
        } else {
          setSatuanKerja('')
          setSatuanKerjaSelected(false)
        }
      }
    } catch (error) {
      if (sequence === satuanKerjaRequestSequence.current) {
        setSatuanKerjaSuggestions([])
        if (preferredSatuanKerja) {
          setSatuanKerja('')
          setSatuanKerjaSelected(false)
        }
        setSatuanKerjaSuggestionsError(
          error instanceof Error ? error.message : 'Gagal memuat satuan kerja.',
        )
      }
    } finally {
      if (sequence === satuanKerjaRequestSequence.current) {
        setLoadingSatuanKerjaSuggestions(false)
      }
    }
  }

  const selectKlpd = (
    value: string,
    preferredInstitution = '',
    preferredSatuanKerja = '',
  ) => {
    const selected = value.trim()
    klpdRequestSequence.current++
    institusiRequestSequence.current++
    satuanKerjaRequestSequence.current++
    setKlpd(selected)
    setKlpdSelected(Boolean(selected))
    setStatusRing(
      !embedded && selected && isSwastaKlpd(selected) ? 'RING 4' : '',
    )
    setIsKlpdSuggestionsOpen(false)
    setKlpdSuggestions([])
    setInstitusiKerja(preferredInstitution)
    setInstitusiSelected(false)
    setInstitusiSuggestions([])
    setShowInstitusiSuggestions(false)
    setLoadingInstitusiSuggestions(false)
    setInstitusiSuggestionsError('')
    setSatuanKerja(preferredSatuanKerja)
    setSatuanKerjaSelected(false)
    setSatuanKerjaSuggestions([])
    setShowSatuanKerjaSuggestions(false)
    setLoadingSatuanKerjaSuggestions(false)
    setSatuanKerjaSuggestionsError('')
    setPemohon('')
    setEntitySuggestions([])
    setShowEntitySuggestions(false)
    setLoadingEntitySuggestions(false)
    setEntitySuggestionsError('')
    entityRequestSequence.current++

    if (!selected) return
    if (isSwastaKlpd(selected)) {
      setPemohon(preferredInstitution)
      void fetchSwastaEntitySuggestions(preferredInstitution, false)
      return
    }

    void fetchInstitusiSuggestions(
      selected,
      preferredInstitution,
      preferredInstitution,
      !preferredInstitution,
    )
    if (preferredInstitution) {
      setInstitusiSelected(true)
      void fetchSatuanKerjaSuggestions(
        selected,
        preferredInstitution,
        preferredSatuanKerja,
        preferredSatuanKerja,
        false,
      )
    }
  }

  const selectInstitusi = (institution: string) => {
    setInstitusiKerja(institution)
    setInstitusiSelected(true)
    setShowInstitusiSuggestions(false)
    setInstitusiSuggestionsError('')
    satuanKerjaRequestSequence.current++
    setSatuanKerja('')
    setSatuanKerjaSelected(false)
    setSatuanKerjaSuggestions([])
    setShowSatuanKerjaSuggestions(false)
    setLoadingSatuanKerjaSuggestions(false)
    setSatuanKerjaSuggestionsError('')
    void fetchSatuanKerjaSuggestions(klpd, institution, '')
  }

  const selectSatuanKerja = (option: SatuanKerjaOption) => {
    setInstitusiKerja(option.institusiKerja || institusiKerja)
    setInstitusiSelected(true)
    setSatuanKerja(option.satuanKerja)
    setSatuanKerjaSelected(true)
    setShowSatuanKerjaSuggestions(false)
    setSatuanKerjaSuggestionsError('')
    // Form Quotation tidak punya isian ring; ikut data satuan kerja.
    if (embedded)
      setStatusRing(
        option.ring && isValidStatusRing(klpd, option.ring) ? option.ring : '',
      )
  }

  const handleBrandPhoto = async (
    event: React.ChangeEvent<HTMLInputElement>,
    item: ProductItem,
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!item.merek.trim()) {
      showNotice('Isi merek produk sebelum mengunggah foto.')
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showNotice('Foto harus berformat JPG, PNG, atau WebP.')
      return
    }
    if (file.size > MAX_SOURCE_PHOTO_BYTES) {
      showNotice('Ukuran foto maksimal 15 MB.')
      return
    }

    try {
      const photo = await preparePhoto(file)
      if (photo.foto.size > MAX_BRAND_PHOTO_BYTES) {
        showNotice('Foto masih lebih dari 2 MB setelah diperkecil. Pilih foto lain.')
        return
      }
      const fotoId = item.fotoId ?? newPhotoId()
      updateItem(item.id, 'fotoId', fotoId)
      setPendingPhotos((previous) => ({ ...previous, [fotoId]: photo }))
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Gagal membaca foto.')
    }
  }

  const closeModal = () => {
    setOpenRevisi(false)
    setOpenUpload(false)
  }

  const handleRevisi = () => setOpenRevisi(true)
  const handleUploadProduk = () => setOpenUpload(true)

  const loadRequest = async (id: string) => {
      const data = await apiLoadEProc(id)

      setStatusAkhir(data.statusAkhir ?? data.statusAkhir ?? '')
      setStatusUsulan(data.statusUsulan ?? data.statusUsulan ?? '')
      setRequestor(data.header?.requestor ?? data.requestor ?? '')
      const loadedPemohon = data.header?.pemohon ?? data.pemohon ?? ''
      const loadedKlpd =
        data.header?.klpd ??
        data.items?.find((item: ProductItem) => item.klpd)?.klpd ??
        ''
      const loadedSatuanKerja = data.header?.segmen ?? data.segmen ?? ''
      selectKlpd(loadedKlpd, loadedPemohon, loadedSatuanKerja)
      setStatusRing(
        data.header?.statusRing ||
          data.statusRing ||
          (!embedded && isSwastaKlpd(loadedKlpd) ? 'RING 4' : ''),
      )
      setDeadline(
        data.header?.deadlineUsulan ??
          data.deadlineUsulan ??
          data.header?.deadline ??
          '',
      )
      const savedLokasi = data.header?.lokasi ?? data.lokasi ?? ''
      setLokasi(savedLokasi ? [savedLokasi] : [])
      setCatatanHeader(data.header?.catatanHeader ?? data.catatan ?? '')
      setBendera(data.header?.bendera ?? data.bendera ?? '')

      setItems(
        Array.isArray(data.items) && data.items.length
          ? data.items.map((item: ProductItem) => ({
              ...item,
              kategori: item.kategori ?? '',
              klpd: undefined,
            }))
          : items,
      )
      setBrandPhotos(data.brandPhotos ?? {})
      setBrandThumbs(data.brandThumbs ?? {})
      setPendingPhotos({})

      setAssignedToUserId(data.header?.assignedToUserId ?? '')
      setInfoId(data.infoId ?? data.requestId ?? 'REQ-')
      setOpenRevisi(false)
      return String(data.statusUsulan ?? '')
  }

  const handleLoadId = async () => {
    try {
      if (!revisiId.trim()) return showNotice('Masukkan Request ID')
      await loadRequest(revisiId.trim())
    } catch (e: any) {
      showNotice(e?.message ?? 'Gagal load')
    }
  }

  useEffect(() => {
    if (!detailId) return
    loadRequest(detailId)
      .then((status) => {
        if (startEditing && ['', 'masuk'].includes(status.trim().toLowerCase()))
          setEditing(true)
      })
      .catch((e: any) => setDetailError(e?.message ?? 'Gagal memuat request'))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat detailId berubah
  }, [detailId])

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null
    setUploadFile(f)
  }

  async function handleSubmitUpload() {
    const XLSX = await loadXLSX()
    if (!uploadFile) {
      showNotice('Pilih file Excel terlebih dahulu')
      return
    }
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const data = e.target?.result
        const workbook = XLSX.read(data, { type: 'binary' })
        const sheetName = workbook.SheetNames[0]
        const sheet = workbook.Sheets[sheetName]

        const jsonData = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1 })
        const rows = jsonData.slice(1) // Lewati header di baris pertama

        const legacyItems = (): ProductItem[] => rows
          .map((row, index) => ({
            id: String(Date.now() + index),
            merek: row[0] ? String(row[0]).trim() : '',
            kategori: '' as const,
            subKategori: row[1] ? String(row[1]).trim() : '',
            qty:
              row[2] && !isNaN(Number(row[2]))
                ? Math.max(1, Number(row[2]))
                : 1,
            spesifikasi: row[3] ? String(row[3]).trim() : '',
            paguPerItem: row[4] && !isNaN(Number(row[4])) ? Number(row[4]) : 0,
            hargaTayang: row[5] && !isNaN(Number(row[5])) ? Number(row[5]) : 0,
            linkInaproc: row[6] ? String(row[6]).trim() : '',
            linkEcom: row[7] ? String(row[7]).trim() : '',
          }))
          .filter((item) => item.merek || item.subKategori || item.spesifikasi) // Abaikan baris kosong

        const newItems: ProductItem[] = embedded
          ? parseQuotationRows(rows, categoryOptions).map((item, index) => ({
              ...item,
              id: String(Date.now() + index),
            }))
          : legacyItems()

        if (newItems.length > 0) {
          setItems(newItems)
          showSuccess(`Berhasil memuat ${newItems.length} produk dari Excel`)
          setOpenUpload(false)
          setUploadFile(null) // Reset file yang dipilih setelah berhasil upload
        } else {
          showNotice('Data Excel kosong atau tidak sesuai dengan format template.')
        }
      } catch (err) {
        console.error('Excel parse error:', err)
        showNotice(
          'Terjadi kesalahan saat membaca file Excel. Pastikan file tidak rusak dan sesuai template.',
        )
      }
    }
    reader.readAsBinaryString(uploadFile)
  }

  const checkFields = () =>
    requestFieldErrors(
      {
        embedded,
        requestor,
        klpdSelected,
        statusRingValid: isValidStatusRing(klpd, statusRing),
        swasta: isSwastaSelected,
        pemohon,
        institusiSelected,
        satuanKerjaSelected,
        deadline,
        lokasi: lokasi[0] ?? '',
        bendera,
        items,
      },
      categoryOptions,
    )
  // Dihitung ulang tiap render: pesan hilang sendiri begitu kolomnya diisi.
  const fieldErrors = showErrors ? checkFields() : null
  const headerErrors = fieldErrors?.header ?? {}

  const handleKirim = async () => {
    setShowErrors(true)
    if (!klpdSelected) {
      showNotice('Pilih KLPD dari daftar.')
      return
    }
    if (!embedded && !isValidStatusRing(klpd, statusRing)) {
      showNotice('Pilih Status Ring yang sesuai dengan KLPD.')
      return
    }
    if (
      isSwastaSelected
        ? !pemohon.trim()
        : !institusiSelected || !satuanKerjaSelected
    ) {
      showNotice(
        isSwastaSelected
          ? 'Pilih nama entitas Swasta.'
          : 'Pilih institusi kerja dan satuan kerja dari daftar.',
      )
      return
    }
    if (!deadline) {
      showNotice('Deadline usulan wajib diisi!')
      return
    }
    if (deadlineWarning) {
      showNotice(deadlineWarning)
      return
    }

    if (embedded && (!requestor.trim() || !lokasi[0] || !bendera)) {
      showNotice('Lengkapi Requestor, Lokasi, dan Bendera.')
      return
    }

    // Validasi kelengkapan data produk
    const hasActiveItem = items.some((it) => it.qty > 0)
    if (!hasActiveItem) {
      showNotice('Minimal harus ada 1 produk.')
      return
    }

    const productError = incompleteProductMessage(items, checkFields().items)
    if (productError) {
      showNotice(productError)
      return
    }

    const activeBrands = new Set(
      items
        .filter((item) => item.qty > 0)
        .map(photoKeyOf),
    )
    const photosForSubmit = Object.fromEntries(
      Object.entries(brandPhotos).filter(
        ([brand]) => activeBrands.has(brand) && !pendingPhotos[brand],
      ),
    )
    const photoValidation = validateBrandPhotos(photosForSubmit, items)
    if (!photoValidation.ok) {
      showNotice(photoValidation.error)
      return
    }

    try {
      setIsSubmitting(true)
      const brandPhotoUploads: Record<string, unknown> = {}
      for (const [brand, photo] of Object.entries(pendingPhotos)) {
        if (activeBrands.has(brand)) {
          brandPhotoUploads[brand] = await uploadPhoto(photo)
        }
      }
      const payload = {
        header: {
          ...(embedded ? { portal: 'qms' } : {}),
          requestor,
          ...requestorFieldsForKlpd(
            klpd,
            institusiKerja,
            satuanKerja,
            pemohon,
          ),
          klpd,
          statusRing,
          deadline,
          lokasi: lokasi[0] || '',
          catatanHeader,
          bendera,
          assignedToUserId: canPickAssignee ? assignedToUserId : '',
        },
        items,
        brandPhotos: photoValidation.photos,
        brandPhotoUploads,
      }

      if (infoId && infoId !== 'REQ-') {
        const updated = await apiUpdateEProc(infoId, payload)
        setBrandPhotos(updated?.brandPhotos ?? photoValidation.photos)
        setBrandThumbs(updated?.brandThumbs ?? {})
        setPendingPhotos({})
        setToast('Request berhasil diperbarui!')
      } else {
        const created = await apiCreateEProc(payload)
        setBrandPhotos(created?.brandPhotos ?? photoValidation.photos)
        setBrandThumbs(created?.brandThumbs ?? {})
        setPendingPhotos({})
        setToast(`Request berhasil diajukan! REQ ID: ${created.requestId}`)
      }
    } catch (e: any) {
      setIsSubmitting(false)
      showNotice(e?.message ?? 'Gagal kirim')
    }
  }

  return (
    <div className='min-h-screen bg-blue-50'>
      <div className='flex'>
        <div className={embedded ? 'flex flex-1 flex-col gap-6' : 'flex-1 p-6 '}>
          <div className={cn('flex items-start justify-between gap-4', !embedded && 'px-3 pt-2 pb-2')}>
            <div>
              <h1 className={embedded ? 'text-lg font-bold text-slate-800' : 'text-3xl font-extrabold pl-4 text-black drop-shadow-sm'}>
                {embedded ? 'Form Quotation' : 'E-PROCUREMENT'}
              </h1>
              <div className={cn('text-sm text-slate-500 font-medium', embedded ? 'mt-1' : 'ml-4 mt-2')}>
                {detailId
                  ? 'Detail request. Tekan Ubah Data untuk merevisi.'
                  : 'Ajukan Request dan Kelola Permintaan Pengadaan.'}
              </div>
            </div>
            {(detailId || backHref) && (
              <div className='flex items-center gap-3'>
                {detailId && renderActions?.(statusAkhir)}
                {backHref && (
                  <Link href={backHref} className='inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50'>
                    Kembali
                  </Link>
                )}
                {!detailId ? null : editing ? (
                  <button
                    type='button'
                    onClick={() => {
                      setEditing(false)
                      loadRequest(detailId).catch(() => null)
                    }}
                    className={cn(embedded ? 'h-10 rounded-lg' : 'h-11 rounded-full', 'bg-gray-200 px-5 text-sm font-semibold text-gray-800 hover:bg-gray-300')}
                  >
                    Batal
                  </button>
                ) : (
                  <button
                    type='button'
                    disabled={!canRevise}
                    title={canRevise ? undefined : 'Request sudah diambil admin, tidak bisa diubah'}
                    onClick={() => setEditing(true)}
                    className={cn(embedded ? 'h-10 rounded-lg' : 'h-11 rounded-full', 'bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50')}
                  >
                    Ubah Data
                  </button>
                )}
              </div>
            )}
          </div>

          {detailError && (
            <div role='alert' className='mx-3 mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700'>
              {detailError}
            </div>
          )}

          <fieldset
            disabled={readOnly}
            className={cn(
              'm-0 min-w-0 border-0 p-0',
              embedded && 'flex flex-col gap-6',
              readOnly && 'pointer-events-none [&_[aria-label^=Perbesar]]:pointer-events-auto',
            )}
          >

          <section className='rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5 md:p-8'>
            <h2 className='mb-5 text-lg font-bold text-slate-800'>
              Informasi Request
            </h2>
            <div className={cn('grid grid-cols-1 gap-5 md:grid-cols-2', embedded ? 'md:grid-cols-4' : 'xl:grid-cols-3')}>
              <div>
                <label className='text-sm font-semibold text-blue-600'>
                  REQUESTOR
                  <Req on={embedded} />
                </label>

                <div className='relative mt-2'>
                  {canPickAssignee ? (
                    <SearchableSelect
                      value={assignedToUserId}
                      aria-invalid={!!headerErrors.requestor}
                      onChange={(val: string) => setAssignedToUserId(val)}
                      options={[
                        { value: '', label: '(Diri sendiri)' },
                        ...assigneeOptions.map((m) => ({
                          value: m.userId,
                          label: displayName(m),
                        })),
                      ]}
                      className='border-0 bg-white'
                      placeholder='Pilih Assignee...'
                    />
                  ) : (
                    // SALES: requestor tampil auto (boleh edit manual kalau mau)
                    <input
                      value={requestor}
                      aria-invalid={!!headerErrors.requestor}
                      onChange={(e) => setRequestor(e.target.value)}
                      className='h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                      placeholder='Nama requestor'
                    />
                  )}
                </div>
                <FieldError message={headerErrors.requestor} />

                {canPickAssignee ? (
                  <div className='mt-2 text-xs text-gray-600'>
                    Leader: bisa assign ke sales team atau diri sendiri.
                    Superadmin/Admin: semua sales/leader.
                  </div>
                ) : null}
              </div>

              <div className='relative'>
                <label className='text-sm font-semibold text-blue-600'>
                  KLPD
                  <Req on={embedded} />
                </label>
                <input
                  required
                  autoComplete='off'
                  aria-invalid={!!headerErrors.klpd}
                  value={klpd}
                  onChange={(e) => {
                    setKlpd(e.target.value)
                    setKlpdSelected(false)
                    setStatusRing('')
                    institusiRequestSequence.current++
                    satuanKerjaRequestSequence.current++
                    entityRequestSequence.current++
                    setPemohon('')
                    setEntitySuggestions([])
                    setShowEntitySuggestions(false)
                    setLoadingEntitySuggestions(false)
                    setEntitySuggestionsError('')
                    setInstitusiKerja('')
                    setInstitusiSelected(false)
                    setInstitusiSuggestions([])
                    setShowInstitusiSuggestions(false)
                    setLoadingInstitusiSuggestions(false)
                    setInstitusiSuggestionsError('')
                    setSatuanKerja('')
                    setSatuanKerjaSelected(false)
                    setSatuanKerjaSuggestions([])
                    setShowSatuanKerjaSuggestions(false)
                    setLoadingSatuanKerjaSuggestions(false)
                    setSatuanKerjaSuggestionsError('')
                    fetchKlpdSuggestions(e.target.value)
                  }}
                  onFocus={() => fetchKlpdSuggestions(klpd)}
                  placeholder='Ketik untuk mencari KLPD...'
                  aria-autocomplete='list'
                  className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                />
                <FieldError message={headerErrors.klpd} />
                {isKlpdSuggestionsOpen && (
                  <div className='absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg'>
                    {loadingKlpdSuggestions ? (
                      <p className='p-3 text-sm text-gray-500'>Memuat...</p>
                    ) : klpdSuggestions.length ? (
                      klpdSuggestions.map((suggestion) => (
                        <button
                          key={suggestion}
                          type='button'
                          onClick={() => selectKlpd(suggestion)}
                          className='block w-full border-b border-gray-100 px-4 py-3 text-left text-sm hover:bg-blue-50 last:border-0'
                        >
                          {suggestion}
                        </button>
                      ))
                    ) : (
                      <p className='p-3 text-sm text-gray-500'>
                        Tidak ada KLPD ditemukan.
                      </p>
                    )}
                    <button
                      type='button'
                      onClick={() => setIsKlpdSuggestionsOpen(false)}
                      className='w-full bg-gray-50 px-4 py-2 text-right text-xs font-semibold text-gray-600'
                    >
                      Tutup
                    </button>
                  </div>
                )}
              </div>

              {isSwastaSelected ? (
                <div>
                  <label className='text-sm font-semibold text-blue-600'>
                    PEMOHON (ENTITY)
                  <Req on={embedded} />
                  </label>
                  <div className='relative mt-2'>
                    <input
                      aria-invalid={!!headerErrors.pemohon}
                      value={pemohon}
                      onChange={(e) => {
                        const value = e.target.value
                        setPemohon(value)
                        void fetchSwastaEntitySuggestions(value)
                      }}
                      onFocus={() => fetchSwastaEntitySuggestions(pemohon)}
                      autoComplete='off'
                      placeholder={
                        embedded
                          ? 'Cari, atau ketik nama baru...'
                          : 'Ketik untuk mencari nama entitas Swasta...'
                      }
                      className='h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                    />
                    <FieldError message={headerErrors.pemohon} />
                    {showEntitySuggestions && (
                      <div className='absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg'>
                        {loadingEntitySuggestions ? (
                          <p className='p-3 text-sm text-gray-500'>
                            Memuat...
                          </p>
                        ) : entitySuggestionsError ? (
                          <p className='p-3 text-sm text-red-600'>
                            {entitySuggestionsError}
                          </p>
                        ) : entitySuggestions.length ? (
                          entitySuggestions.map((entity) => (
                            <button
                              key={entity}
                              type='button'
                              onClick={() => {
                                setPemohon(entity)
                                setShowEntitySuggestions(false)
                              }}
                              className='block w-full border-b border-gray-100 px-4 py-3 text-left text-sm hover:bg-blue-50 last:border-0'
                            >
                              {entity}
                            </button>
                          ))
                        ) : (
                          <p className='p-3 text-sm text-gray-500'>
                            Tidak ada nama entitas ditemukan.
                          </p>
                        )}
                        {embedded && pemohon.trim() && (
                          <button
                            type='button'
                            onClick={() => setShowEntitySuggestions(false)}
                            className='block w-full px-4 py-3 text-left text-sm font-semibold text-blue-600 hover:bg-blue-50'
                          >
                            + Pakai &quot;{pemohon.trim()}&quot; sebagai data baru
                          </button>
                        )}
                        <button
                          type='button'
                          onClick={() => setShowEntitySuggestions(false)}
                          className='w-full bg-gray-50 px-4 py-2 text-right text-xs font-semibold text-gray-600'
                        >
                          Tutup
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div className='relative'>
                    <label className='text-sm font-semibold text-blue-600'>
                      INSTITUSI KERJA
                  <Req on={embedded} />
                    </label>
                    <input
                      aria-invalid={!!headerErrors.institusi}
                      value={institusiKerja}
                      onChange={(e) => {
                        const value = e.target.value
                        setInstitusiKerja(value)
                        setInstitusiSelected(false)
                        setSatuanKerja('')
                        setSatuanKerjaSelected(false)
                        setSatuanKerjaSuggestions([])
                        setShowSatuanKerjaSuggestions(false)
                        setSatuanKerjaSuggestionsError('')
                        satuanKerjaRequestSequence.current++
                        fetchInstitusiSuggestions(klpd, value)
                      }}
                      onFocus={() =>
                        fetchInstitusiSuggestions(klpd, institusiKerja)
                      }
                      disabled={!klpdSelected}
                      placeholder={
                        klpdSelected
                          ? 'Pilih / cari institusi kerja...'
                          : 'Pilih KLPD dahulu'
                      }
                      autoComplete='off'
                      className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500 disabled:bg-gray-100'
                    />
                    <FieldError message={headerErrors.institusi} />
                    {showInstitusiSuggestions && klpdSelected && (
                      <div className='absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg'>
                        {loadingInstitusiSuggestions ? (
                          <p className='p-3 text-sm text-gray-500'>Memuat...</p>
                        ) : institusiSuggestions.length ? (
                          institusiSuggestions.map((institution) => (
                            <button
                              key={institution}
                              type='button'
                              onClick={() => selectInstitusi(institution)}
                              className='block w-full border-b border-gray-100 px-4 py-3 text-left text-sm hover:bg-blue-50 last:border-0'
                            >
                              {institution}
                            </button>
                          ))
                        ) : (
                          <p className='p-3 text-sm text-gray-500'>
                            Tidak ada institusi ditemukan.
                          </p>
                        )}
                        <button
                          type='button'
                          onClick={() => setShowInstitusiSuggestions(false)}
                          className='w-full bg-gray-50 px-4 py-2 text-right text-xs font-semibold text-gray-600'
                        >
                          Tutup
                        </button>
                      </div>
                    )}
                    {institusiSuggestionsError && (
                      <p className='mt-1 text-xs text-red-600'>
                        {institusiSuggestionsError}
                      </p>
                    )}
                  </div>

                  <div className='relative'>
                    <label className='text-sm font-semibold text-blue-600'>
                      SATUAN KERJA
                  <Req on={embedded} />
                    </label>
                    <input
                      aria-invalid={!!headerErrors.satuanKerja}
                      value={satuanKerja}
                      onChange={(e) => {
                        const value = e.target.value
                        setSatuanKerja(value)
                        setSatuanKerjaSelected(false)
                        fetchSatuanKerjaSuggestions(klpd, institusiKerja, value)
                      }}
                      onFocus={() =>
                        fetchSatuanKerjaSuggestions(
                          klpd,
                          institusiKerja,
                          satuanKerjaSelected ? '' : satuanKerja,
                        )
                      }
                      disabled={!institusiSelected}
                      placeholder={
                        institusiSelected
                          ? 'Pilih dari daftar / ketik untuk mencari...'
                          : 'Pilih institusi kerja dahulu'
                      }
                      autoComplete='off'
                      className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500 disabled:bg-gray-100'
                    />
                    <FieldError message={headerErrors.satuanKerja} />
                    {showSatuanKerjaSuggestions && institusiSelected && (
                      <div className='absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg'>
                        {loadingSatuanKerjaSuggestions ? (
                          <p className='p-3 text-sm text-gray-500'>Memuat...</p>
                        ) : satuanKerjaSuggestions.length ? (
                          satuanKerjaSuggestions.map((option) => (
                            <button
                              key={option._id}
                              type='button'
                              onClick={() => selectSatuanKerja(option)}
                              className='block w-full border-b border-gray-100 px-4 py-3 text-left text-sm hover:bg-blue-50 last:border-0'
                            >
                              <span className='block font-semibold'>
                                {option.satuanKerja}
                              </span>
                              <span className='mt-0.5 block text-xs text-gray-500'>
                                {[option.institusiKerja, option.ring]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </span>
                            </button>
                          ))
                        ) : (
                          <p className='p-3 text-sm text-gray-500'>
                            Tidak ada satuan kerja ditemukan.
                          </p>
                        )}
                        <button
                          type='button'
                          onClick={() => setShowSatuanKerjaSuggestions(false)}
                          className='w-full bg-gray-50 px-4 py-2 text-right text-xs font-semibold text-gray-600'
                        >
                          Tutup
                        </button>
                      </div>
                    )}
                    {satuanKerjaSuggestionsError && (
                      <p className='mt-1 text-xs text-red-600'>
                        {satuanKerjaSuggestionsError}
                      </p>
                    )}
                  </div>
                </>
              )}

              {!embedded && (
              <div>
                <label className='text-sm font-semibold text-blue-600'>
                  STATUS RING
                  {isSwastaSelected ? ' (OTOMATIS)' : ''}
                </label>
                <SearchableSelect
                  aria-invalid={!!headerErrors.statusRing}
                  value={statusRing}
                  onChange={(value: string) => setStatusRing(value)}
                  options={
                    isSwastaSelected
                      ? [{ value: 'RING 4', label: 'RING 4' }]
                      : ['RING 1', 'RING 2', 'RING 3'].map((ring) => ({
                          value: ring,
                          label: ring,
                        }))
                  }
                  isDisabled={!klpdSelected || isSwastaSelected}
                  className='mt-2 border-0 bg-white'
                  placeholder={
                    isSwastaSelected
                      ? 'RING 4'
                      : klpdSelected
                        ? 'Pilih status ring...'
                        : 'Pilih KLPD dahulu'
                  }
                />
                <FieldError message={headerErrors.statusRing} />
              </div>
              )}

              <div>
                <label className='text-sm font-semibold text-blue-600'>
                  DEADLINE USULAN
                  <Req on={embedded} />
                </label>
                <div className='relative mt-2'>
                  <input
                    aria-invalid={!!(headerErrors.deadline || deadlineWarning)}
                    type='date'
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    onClick={(e) => {
                      if ('showPicker' in HTMLInputElement.prototype) {
                        e.currentTarget.showPicker()
                      }
                    }}
                    className={cn(
                      'h-12 w-full rounded-xl border px-4 pr-12 text-sm outline-none focus:ring-2 cursor-pointer',
                      deadlineWarning || headerErrors.deadline
                        ? 'border-red-500 focus:ring-red-200 focus:border-red-500'
                        : 'border-gray-200 focus:ring-blue-200',
                    )}
                  />
                </div>
                <FieldError message={headerErrors.deadline} />
                {deadlineWarning && (
                  <p className='mt-1 text-xs text-red-500 font-semibold'>
                    ⚠️ {deadlineWarning}
                  </p>
                )}
              </div>

              <div>
                <label className='text-sm font-semibold text-blue-600'>
                  LOKASI
                  <Req on={embedded} />
                </label>
                <SearchableSelect
                  aria-invalid={!!headerErrors.lokasi}
                  value={lokasiValue}
                  onChange={(val: string) => setLokasi([val])}
                  options={[
                    { value: '', label: '-- Pilih Lokasi --' },
                    // Lokasi lama yang tidak ada di daftar tetap tampil sebagai pilihan saat request diedit.
                    ...(lokasiValue && !paramLokasi.includes(lokasiValue) ? [lokasiValue] : []).concat(paramLokasi).map((l) => ({ value: l, label: l })),
                  ]}
                  className='mt-2 border-0 bg-white'
                  placeholder='Pilih Lokasi...'
                />
                <FieldError message={headerErrors.lokasi} />
              </div>

              <div>
                <label
                  htmlFor='bendera'
                  className='text-sm font-semibold text-blue-600'
                >
                  BENDERA
                  <Req on={embedded} />
                </label>
                <SearchableSelect
                  aria-invalid={!!headerErrors.bendera}
                  inputId='bendera'
                  value={bendera}
                  onChange={setBendera}
                  options={paramBendera.map((b) => ({ value: b, label: b }))}
                  isClearable
                  className='mt-2 border-0 bg-white'
                  placeholder='Pilih Bendera...'
                />
                <FieldError message={headerErrors.bendera} />
              </div>

              <div className={embedded ? undefined : 'md:col-span-2 xl:col-span-3'}>
                <label
                  htmlFor='catatan-header'
                  className='text-sm font-semibold text-blue-600'
                >
                  CATATAN HEADER
                </label>
                {embedded ? (
                  <input
                    id='catatan-header'
                    value={catatanHeader}
                    onChange={(e) => setCatatanHeader(e.target.value)}
                    placeholder='Tulis catatan untuk request ini...'
                    className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                  />
                ) : (
                  <Textarea
                    id='catatan-header'
                    value={catatanHeader}
                    onChange={(e) => setCatatanHeader(e.target.value)}
                    rows={2}
                    placeholder='Tulis catatan untuk request ini...'
                    className='mt-2 min-h-14 resize-y rounded-xl border-gray-200 px-4'
                  />
                )}
              </div>
            </div>
          </section>

          {canPickCatalog &&
            (() => {
              const shared = {
                penyedia: bendera ? penyediaForBendera(bendera) : '',
                onPick: pickCatalogProduct,
                counts: pickedCounts,
                categories: categoryOptions,
                mappings: categoryMappings,
                priceOf,
              }
              const suffix = priceLabel ? ` (${priceLabel})` : ''
              return (
                <>
                  <CatalogCardPicker
                    key={`main-${bendera}`}
                    title={`Pilih Main Product${suffix}`}
                    fixedKategori={CATALOG_MAIN_LABEL}
                    {...shared}
                  />
                  <CatalogCardPicker
                    key={`other-${bendera}`}
                    title={`Pilih Produk Lainnya${suffix}`}
                    excludeKategori={CATALOG_MAIN_LABEL}
                    {...shared}
                  />
                </>
              )
            })()}

          <section className='flex flex-col gap-6 md:flex-row md:items-center md:justify-between'>
            <div className='flex items-center gap-1.5'>
              <h2 className={embedded ? 'text-lg font-bold text-slate-800' : 'text-3xl my-6 font-semibold text-black'}>
                Daftar Produk
              </h2>
              <span className={cn('grid place-items-center bg-gray-600 text-white', embedded ? 'ml-2 h-7 min-w-7 rounded-md px-2 text-xs font-bold' : 'h-10 min-w-10 rounded-xl px-3')}>
                {totalProduk}
              </span>
            </div>

            <div className='flex flex-wrap gap-3'>
              {!detailId && (
                <button
                  onClick={handleRevisi}
                  className={cn(embedded ? 'h-10 rounded-lg' : 'h-11 rounded-full', 'bg-red-600 px-5 text-sm font-semibold text-white ring-1 ring-black/10 hover:bg-red-700')}
                >
                  Load/Revisi
                </button>
              )}

              <button
                onClick={handleUploadProduk}
                className={cn(embedded ? 'h-10 rounded-lg' : 'h-11 rounded-full', 'bg-green-600 px-5 text-sm font-semibold text-white ring-1 ring-black/10 hover:bg-green-700')}
              >
                Upload Produk
              </button>
            </div>
          </section>

          {/* PRODUCT CARDS */}
          <section className='space-y-6'>
            {items.map((it, idx) => {
              const merekField = (
                    <div className={embedded ? 'md:col-span-3' : 'md:col-span-4'}>
                      <label className='text-sm font-semibold text-blue-600'>
                        {embedded ? 'MERK' : 'MEREK PRODUK'}
                        <Req on={embedded} />
                      </label>
                      {embedded ? (
                        <SearchableSelect
                          aria-invalid={!!fieldErrors?.items[it.id]?.merek}
                          value={it.merek}
                          onChange={(val: string) =>
                            updateItem(it.id, 'merek', val)
                          }
                          // Nilai lama atau dari Excel tetap tampil walau tidak ada di katalog.
                          options={[...new Set([...brands, it.merek])]
                            .filter(Boolean)
                            .map((brand) => ({ value: brand, label: brand }))}
                          allowCreate
                          className='mt-2 border-0 bg-white'
                          placeholder='Pilih atau ketik merek...'
                          aria-label='Merek produk'
                        />
                      ) : (
                        <input
                          required
                          aria-invalid={!!fieldErrors?.items[it.id]?.merek}
                          value={it.merek}
                          onChange={(e) =>
                            updateItem(it.id, 'merek', e.target.value)
                          }
                          className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                        />
                      )}
                      <FieldError message={fieldErrors?.items[it.id]?.merek} />
                    </div>
              )
              const kategoriField = (
                    <div className={embedded ? 'md:col-span-3' : 'md:col-span-4'}>
                      <label className='text-sm font-semibold text-blue-600'>
                        KATEGORI
                        <Req on={embedded} />
                      </label>
                      <select
                        required
                        aria-invalid={!!fieldErrors?.items[it.id]?.kategori}
                        value={
                          embedded && it.kategori === MAIN_KEY
                            ? `${MAIN_KEY}|${mainGroups[it.id] ?? mainProductGroupOf(it.subKategori)}`
                            : it.kategori
                        }
                        onChange={(e) => {
                          const [kategori, part] = e.target.value.split('|') as [
                            SpecialistCategory | '',
                            MainProductGroup | undefined,
                          ]
                          if (part) setMainGroups((prev) => ({ ...prev, [it.id]: part }))
                          setItems((prev) =>
                            prev.map((item) =>
                              item.id === it.id
                                ? { ...item, kategori, subKategori: '' }
                                : item,
                            ),
                          )
                        }}
                        className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                      >
                        <option value=''>-- Pilih Kategori --</option>
                        {categoryOptions.flatMap((category) =>
                          embedded && category === MAIN_KEY
                            ? [
                                <option key={`${category}|MAIN`} value={`${category}|MAIN`}>Main Product</option>,
                                <option key={`${category}|LAINNYA`} value={`${category}|LAINNYA`}>Lainnya</option>,
                              ]
                            : [
                                <option key={category} value={category}>
                                  {categoryLabel(category)}
                                </option>,
                              ],
                        )}
                      </select>
                      <FieldError message={fieldErrors?.items[it.id]?.kategori} />
                    </div>
              )
              const qtyField = (
                    <div className={embedded ? 'md:col-span-3' : 'md:col-span-4'}>
                      <label className='text-sm font-semibold text-blue-600'>
                        QTY
                      </label>
                      <input
                        type='number'
                        min={embedded ? 1 : 0}
                        required
                        aria-invalid={!!fieldErrors?.items[it.id]?.qty}
                        value={it.qty}
                        onChange={(e) => {
                          const val = Number(e.target.value)
                          updateItem(it.id, 'qty', val < (embedded ? 1 : 0) ? (embedded ? 1 : 0) : val)
                        }}
                        className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                      />
                      <FieldError message={fieldErrors?.items[it.id]?.qty} />
                    </div>
              )
              const subField = (
                    <div className={embedded ? 'md:col-span-3' : 'md:col-span-8'}>
                      <label className='text-sm font-semibold text-blue-600'>
                        SUB-KATEGORI
                        <Req on={embedded} />
                      </label>
                      <SearchableSelect
                                                required
                        aria-invalid={!!fieldErrors?.items[it.id]?.subKategori}
                        value={it.subKategori}
                        onChange={(val: string) =>
                          updateItem(it.id, 'subKategori', val)
                        }
                        options={[
                          { value: '', label: '-- Pilih Produk --' },
                          ...(embedded && it.kategori === MAIN_KEY
                            ? subcategoriesForMainProductGroup(
                                categoryMappings,
                                it.kategori,
                                mainGroups[it.id] ?? mainProductGroupOf(it.subKategori),
                              )
                            : subcategoriesForGroup(categoryMappings, it.kategori)
                          ).map((subKategori) => ({
                            value: subKategori,
                            label: subKategori,
                          })),
                          ...(embedded && it.kategori !== MAIN_KEY
                            ? [{ value: NO_SUBCATEGORY, label: NO_SUBCATEGORY }]
                            : []),
                          // Sub-kategori dari katalog yang di luar daftar Main/Lainnya tetap tampil.
                          ...(embedded && it.kategori === MAIN_KEY && it.subKategori &&
                            !subcategoriesForMainProductGroup(
                              categoryMappings,
                              it.kategori,
                              mainGroups[it.id] ?? mainProductGroupOf(it.subKategori),
                            ).includes(it.subKategori)
                            ? [{ value: it.subKategori, label: it.subKategori }]
                            : []),
                        ]}
                        className='mt-2 border-0 bg-white'
                        placeholder='Pilih Produk...'
                      />
                      <FieldError message={fieldErrors?.items[it.id]?.subKategori} />
                      {categoryMappingsError && (
                        <p className='mt-1 text-xs text-red-600'>
                          {categoryMappingsError}
                        </p>
                      )}
                    </div>
              )
              const fotoField = (
                    <div className={embedded ? '' : 'md:col-span-4'}>
                      <label className='text-sm font-semibold text-blue-600'>
                        FOTO{embedded ? ' (OPSIONAL)' : ''}
                      </label>
                      {(() => {
                        const brand = photoKeyOf(it)
                        const pending = pendingPhotos[brand]
                        const full = pending?.fotoUrl ?? brandPhotos[brand]
                        const thumb =
                          pending?.thumbUrl ?? brandThumbs[brand] ?? full
                        return (
                          <div className='mt-2 flex items-center gap-4 rounded-xl border border-gray-200 bg-white p-3'>
                            {full ? (
                              <ProductPhotoThumb
                                full={full}
                                thumb={thumb}
                                alt={`foto produk ${it.merek}`}
                              />
                            ) : (
                              <div className='grid size-24 shrink-0 place-items-center rounded-md border border-dashed border-gray-300 bg-gray-50 text-gray-400'>
                                <ImageIcon className='size-8' strokeWidth={1.5} aria-hidden />
                              </div>
                            )}
                            <div className='flex min-w-0 flex-col items-start gap-2'>
                              <label className='inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-blue-50 px-3 text-sm font-semibold text-blue-700 hover:bg-blue-100 focus-within:ring-2 focus-within:ring-blue-300 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50'>
                                <ImagePlus className='size-4' aria-hidden />
                                {full ? 'Ganti foto' : 'Unggah foto'}
                                <input
                                  type='file'
                                  accept='image/jpeg,image/png,image/webp'
                                  onChange={(e) => handleBrandPhoto(e, it)}
                                  className='sr-only'
                                />
                              </label>
                            </div>
                          </div>
                        )
                      })()}
                    </div>
              )
              const spekField = (
                  <div className='mt-6'>
                    <label className='text-sm font-semibold text-blue-600'>
                      SPESIFIKASI DETAIL
                      <Req on={embedded} />
                    </label>
                    <textarea
                      required
                      aria-invalid={!!fieldErrors?.items[it.id]?.spesifikasi}
                      value={it.spesifikasi}
                      onChange={(e) =>
                        updateItem(it.id, 'spesifikasi', e.target.value)
                      }
                      rows={4}
                      className='mt-2 w-full resize-none rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                    />
                    <FieldError message={fieldErrors?.items[it.id]?.spesifikasi} />
                  </div>
              )
              return (
              <div
                key={it.id}
                className='relative overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5'
              >
                <div
                  className={`absolute inset-y-0 left-0 w-2 bg-blue-600`}
                />

                <div
                  className={`absolute left-5 top-5 grid h-10 w-10 place-items-center rounded-full text-sm font-bold text-white bg-blue-600`}
                >
                  {idx + 1}
                </div>

                <button
                  onClick={() => removeItem(it.id)}
                  className='absolute right-6 top-4 rounded-full px-3 py-2 ring-1 ring-gray-300 bg-white text-black font-extrabold hover:bg-gray-100'
                  aria-label='Remove item'
                  title='Remove item'
                >
                  X
                </button>

                <div className='mb-6 p-8 pl-20'>
                  <div className='grid grid-cols-1 gap-5 md:grid-cols-12'>
                    {embedded ? (
                      <>
                        {kategoriField}
                        {subField}
                        {merekField}
                        {qtyField}
                      </>
                    ) : (
                      <>
                        {merekField}
                        {kategoriField}
                        {qtyField}
                        {subField}
                        {fotoField}
                      </>
                    )}
                  </div>

                  {!embedded && spekField}

                  <div className='mt-6 grid grid-cols-1 gap-6 md:grid-cols-12'>
                    <div className='md:col-span-3'>
                      <label className='text-sm font-semibold text-blue-600'>
                        PAGU PER ITEM
                      </label>
                      <ThousandsInput
                        required
                        aria-invalid={!!fieldErrors?.items[it.id]?.paguPerItem}
                        value={it.paguPerItem}
                        onValueChange={(v) => updateItem(it.id, 'paguPerItem', v)}
                        className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                      />
                      <FieldError message={fieldErrors?.items[it.id]?.paguPerItem} />
                    </div>

                    {!hideTayang && (
                      <>
                    <div className='md:col-span-3'>
                      <label className='text-sm font-semibold text-blue-600'>
                        {(embedded && priceLabel ? priceLabel : 'Harga Tayang').toUpperCase()}
                        {embedded ? ' (OPSIONAL)' : ''}
                      </label>
                      <ThousandsInput
                        required={!embedded}
                        aria-invalid={!!fieldErrors?.items[it.id]?.hargaTayang}
                        value={it.hargaTayang}
                        onValueChange={(v) => updateItem(it.id, 'hargaTayang', v)}
                        className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                      />
                      <FieldError message={fieldErrors?.items[it.id]?.hargaTayang} />
                    </div>

                    <div className='md:col-span-3'>
                      <label className='text-sm font-semibold text-blue-600'>
                        LINK INAPROC{embedded ? ' (OPSIONAL)' : ''}
                      </label>
                      <input
                        required={!embedded}
                        aria-invalid={!!fieldErrors?.items[it.id]?.linkInaproc}
                        value={it.linkInaproc}
                        onChange={(e) =>
                          updateItem(it.id, 'linkInaproc', e.target.value)
                        }
                        className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                      />
                      <FieldError message={fieldErrors?.items[it.id]?.linkInaproc} />
                    </div>

                    <div className='md:col-span-3'>
                      <label className='text-sm font-semibold text-blue-600'>
                        LINK E-COM{embedded ? ' (OPSIONAL)' : ''}
                      </label>
                      <input
                        required={!embedded}
                        aria-invalid={!!fieldErrors?.items[it.id]?.linkEcom}
                        value={it.linkEcom}
                        onChange={(e) =>
                          updateItem(it.id, 'linkEcom', e.target.value)
                        }
                        className='mt-2 h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm outline-none focus:ring-2 focus:ring-blue-200 aria-invalid:border-red-500'
                      />
                      <FieldError message={fieldErrors?.items[it.id]?.linkEcom} />
                    </div>
                      </>
                    )}
                  </div>

                  {embedded && (
                    <div className='mt-6 grid grid-cols-1 gap-5 md:grid-cols-4'>
                      <div className='md:col-span-3 [&>div]:mt-0'>{spekField}</div>
                      <div>{fotoField}</div>
                    </div>
                  )}
                </div>
              </div>
              )
            })}
          </section>

          <section className='rounded-2xl bg-white p-7 shadow-sm ring-1 ring-black/5'>
            <div className='grid grid-cols-1 gap-6 md:grid-cols-12 md:items-center'>
              <div className='md:col-span-4'>
                <div className='flex h-14 w-full items-center rounded-xl border border-gray-200 bg-white px-5 text-sm font-semibold text-gray-700'>
                  <span className='text-gray-500'>ID :</span>
                  <span className='ml-2'>{infoId || '-'}</span>
                </div>
              </div>

              <div className={cn('md:col-span-8 flex w-full justify-end gap-4', readOnly && 'hidden')}>
                <button
                  onClick={addItem}
                  className='inline-flex h-14 items-center gap-2 rounded-full bg-blue-600 px-5 text-md font-extrabold text-gray-50 shadow-sm hover:bg-blue-700'
                >
                  <span className='text-lg leading-none'></span> TAMBAH PRODUK
                </button>

                <button
                  onClick={handleKirim}
                  disabled={isSubmitting}
                  className='inline-flex h-14 items-center justify-center rounded-full bg-green-600 px-20 text-md font-extrabold tracking-wide text-gray-50 shadow-sm hover:bg-green-700 disabled:opacity-70 disabled:cursor-not-allowed'
                >
                  {isSubmitting ? (
                    <>
                      <svg
                        className='mr-3 h-5 w-5 animate-spin text-white'
                        xmlns='http://www.w3.org/2000/svg'
                        fill='none'
                        viewBox='0 0 24 24'
                      >
                        <circle
                          className='opacity-25'
                          cx='12'
                          cy='12'
                          r='10'
                          stroke='currentColor'
                          strokeWidth='4'
                        ></circle>
                        <path
                          className='opacity-75'
                          fill='currentColor'
                          d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'
                        ></path>
                      </svg>
                      MENGIRIM...
                    </>
                  ) : (
                    detailId ? 'SIMPAN PERUBAHAN' : 'KIRIM REQUEST'
                  )}
                </button>
              </div>
            </div>
          </section>
          </fieldset>
        </div>

        {openRevisi && (
          <div className='fixed inset-0 z-50 flex items-center justify-center'>
            <div
              className='absolute inset-0 bg-black/35'
              onClick={closeModal}
            />
            <div className='relative w-180 max-w-[92vw] rounded-2xl bg-white p-7 shadow-xl'>
              <div className='text-sm font-semibold tracking-wide text-gray-900'>
                MASUKAN ID
              </div>

              <div className='mt-4 flex overflow-hidden rounded-xl bg-gray-300/70'>
                <input
                  value={revisiId}
                  onChange={(e) => setRevisiId(e.target.value)}
                  className='h-12 flex-1 bg-transparent px-4 text-sm outline-none'
                />
                <button
                  onClick={handleLoadId}
                  className='h-12 bg-blue-600 px-6 text-sm font-semibold text-white hover:bg-blue-700'
                >
                  LOAD ID
                </button>
              </div>
            </div>
          </div>
        )}

        {openUpload && (
          <div className='fixed inset-0 z-50 flex items-center justify-center'>
            <div
              className='absolute inset-0 bg-black/35'
              onClick={closeModal}
            />
            <div className='relative w-180 max-w-[92vw] rounded-2xl bg-white p-7 shadow-xl'>
              <div className='text-sm font-semibold tracking-wide text-gray-900'>
                UPLOAD EXCEL
              </div>

              <div className='mt-4 rounded-xl bg-gray-300/70 px-4 py-3'>
                <label className='flex cursor-pointer items-center justify-center gap-3 rounded-lg py-2 text-sm font-semibold text-gray-700 hover:bg-black/5'>
                  <input
                    type='file'
                    accept='.xlsx,.xls,.csv'
                    className='hidden'
                    onChange={handlePickFile}
                  />
                  PILIH FILE
                  {uploadFile && (
                    <span className='ml-2 text-xs font-medium text-gray-600'>
                      ({uploadFile.name})
                    </span>
                  )}
                </label>
              </div>

              <div className='mt-3 text-center text-sm text-gray-800'>
                Unduh Template?{' '}
                <a
                  href={
                    embedded
                      ? '/templates/template-quotation.xlsx'
                      : '/templates/template-eproc.xlsx'
                  }
                  className='font-semibold text-blue-600 hover:underline'
                  download
                >
                  download
                </a>
              </div>

              <div className='mt-5 flex justify-end gap-2'>
                <button
                  onClick={closeModal}
                  className='h-10 rounded-lg bg-white px-4 text-sm font-semibold ring-1 ring-black/10 hover:bg-gray-50'
                >
                  BATAL
                </button>
                <button
                  onClick={handleSubmitUpload}
                  className='h-10 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700'
                >
                  UPLOAD
                </button>
              </div>
            </div>
          </div>
        )}
        {notice && (
          <Toast key={notice.id} tone={notice.tone ?? 'error'} message={notice.message} duration={4000} onDone={clearNotice} />
        )}
        {toast && (
          <Toast
            message={toast}
            duration={2500}
            onDone={() => {
              setToast(null)
              if (onSaved) {
                setEditing(false)
                onSaved()
                return
              }
              // Di portal QMS langsung ke daftar request; halaman lama dimuat ulang.
              if (window.location.pathname.startsWith('/qms/')) window.location.assign('/qms/sales/eproc')
              else window.location.reload()
            }}
          />
        )}
      </div>
    </div>
  )
}
