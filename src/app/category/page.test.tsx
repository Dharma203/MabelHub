import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import CategoryPage from './page'

const mockRouter = { replace: jest.fn() }
const mockSession = { user: { role: 'SUPERADMIN' }, loading: false }
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }))
jest.mock('@/components/session/SessionProvider', () => ({
  useSession: () => mockSession,
}))

const data: Record<string, unknown> = {
  '/api/category-mappings': {
    data: [
      { _id: 'm1', subKategori: 'PRINTER', group: 'ELEKTRONIK_OFFICE', picUtamaId: 'off', picBackupId: null },
    ],
  },
  '/api/parameters': { data: { sub_kategori: ['PRINTER', 'SAPU'] } },
  '/api/users': {
    data: [
      { _id: 'off', fullName: 'Admin Office', role: 'ADMIN_SPECIALIST', specialistCategories: ['ELEKTRONIK_OFFICE'] },
      { _id: 'home', fullName: 'Admin Home', role: 'ADMIN_SPECIALIST', specialistCategories: ['ELEKTRONIK_HOME_USE'] },
      { _id: 'inst', fullName: 'Admin Instalasi', role: 'ADMIN_SPECIALIST', specialistCategories: ['ELEKTRONIK_INSTALASI'] },
    ],
  },
}

const fetchMock = jest.fn(async (url: string) => ({
  ok: true,
  json: async () => data[url] ?? {},
}))

beforeEach(() => {
  fetchMock.mockClear()
  global.fetch = fetchMock as unknown as typeof fetch
})

// Render halaman ini di jsdom bisa >30 dtk per test di runner CI yang lambat.
jest.setTimeout(120000)

describe('Halaman Category', () => {
  it('menampilkan sub kategori terpetakan dan yang belum', async () => {
    render(<CategoryPage />)
    expect(await screen.findByLabelText('Kategori SAPU')).toHaveValue('')
    expect(screen.getByLabelText('Kategori PRINTER')).toHaveValue('ELEKTRONIK_OFFICE')
  })

  it('bisa memilih beberapa PIC backup lalu menyimpannya sebagai daftar', async () => {
    render(<CategoryPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'PIC backup PRINTER' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Admin Home' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Admin Instalasi' }))
    expect(screen.getByText('2 akun dipilih')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Simpan'))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/category-mappings/m1',
        expect.objectContaining({
          method: 'PUT',
          body: expect.stringContaining('"picBackupIds":["home","inst"]'),
        }),
      ),
    )
  })

  it('bulk update: satu kali terapkan memetakan semua baris terpilih', async () => {
    window.confirm = jest.fn(() => true)
    render(<CategoryPage />)
    fireEvent.click(await screen.findByLabelText('Pilih semua'))
    fireEvent.change(screen.getByLabelText('Bulk kategori'), {
      target: { value: 'ELEKTRONIK_OFFICE' },
    })
    fireEvent.change(screen.getByLabelText('Bulk PIC utama'), { target: { value: 'off' } })
    fireEvent.click(screen.getByLabelText('Bulk PIC backup', { selector: 'button' }))
    fireEvent.click(screen.getByLabelText('Admin Home'))
    fireEvent.click(screen.getByText('Terapkan ke 2'))

    await screen.findByText('2 sub kategori diperbarui')
    const saved = (fetchMock.mock.calls as unknown as [string, RequestInit?][])
      .filter(([, init]) => init?.method)
      .map(([url, init]) => [url, init!.method, JSON.parse(String(init!.body))])
    const nilai = { group: 'ELEKTRONIK_OFFICE', picUtamaId: 'off', picBackupIds: ['home'] }
    expect(saved).toEqual([
      ['/api/category-mappings/m1', 'PUT', { subKategori: 'PRINTER', ...nilai }],
      ['/api/category-mappings', 'POST', { subKategori: 'SAPU', ...nilai }],
    ])
  })

  const posts = () =>
    (fetchMock.mock.calls as unknown as [string, RequestInit?][])
      .filter(([, init]) => init?.method === 'POST')
      .map(([url, init]) => [url, JSON.parse(String(init!.body))])

  it('tambah kategori mengirim nama ke API kategori', async () => {
    render(<CategoryPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Tambah kategori' }))
    fireEvent.change(screen.getByLabelText('Nama kategori baru'), {
      target: { value: 'Alat Tulis' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tambahkan' }))

    await screen.findByText('Kategori ditambahkan')
    expect(posts()).toEqual([['/api/categories', { name: 'Alat Tulis' }]])
  })

  it('tambah sub-kategori menyimpan ke Parameter lalu memetakannya', async () => {
    render(<CategoryPage />)
    await screen.findByLabelText('Kategori SAPU')
    fireEvent.click(screen.getByRole('button', { name: 'Tambah sub-kategori' }))
    fireEvent.change(screen.getByLabelText('Nama sub-kategori baru'), {
      target: { value: 'Scanner' },
    })
    fireEvent.change(screen.getByLabelText('Masuk kategori'), {
      target: { value: 'ELEKTRONIK_OFFICE' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tambahkan' }))

    await screen.findByText('Sub kategori ditambahkan')
    expect(posts()).toEqual([
      ['/api/parameters', { key: 'sub_kategori', value: 'SCANNER' }],
      [
        '/api/category-mappings',
        { subKategori: 'SCANNER', group: 'ELEKTRONIK_OFFICE', picUtamaId: 'off', picBackupIds: [] },
      ],
    ])
  })

  it('edit nama sub kategori mengirim nama lama dan baru', async () => {
    render(<CategoryPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit nama SAPU' }))
    fireEvent.change(screen.getByLabelText('Nama baru SAPU'), {
      target: { value: 'Sapu Lantai' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ganti' }))

    await screen.findByText('Nama diganti')
    expect(posts()).toEqual([
      ['/api/category-mappings/rename', { from: 'SAPU', to: 'Sapu Lantai' }],
    ])
  })

  it('memetakan sub kategori baru: PIC kategori terisi otomatis lalu disimpan lewat POST', async () => {
    render(<CategoryPage />)
    fireEvent.change(await screen.findByLabelText('Kategori SAPU'), {
      target: { value: 'ELEKTRONIK_OFFICE' },
    })
    expect(screen.getByLabelText('PIC utama SAPU')).toHaveValue('off')
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }))

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/category-mappings',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
  })
})
