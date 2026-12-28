import { fireEvent, render, screen, within } from '@testing-library/react'
import { PRODUCT_PHOTO_CLASS, ProductPhotoThumb } from '@/components/ui/product-photo-thumb'

const BASE64 = 'data:image/png;base64,aGVsbG8='
const PATH = '/api/uploads/e-procurement/req-daikin.png'
const KEYED = '/api/e-procurement/requests/REQ-1/photo?brand=daikin&size=full&v=abc'

describe('ProductPhotoThumb', () => {
  it('foto storage: thumbnail berukuran standar, lazy, dan tidak berupa tautan', () => {
    const thumb = KEYED.replace('size=full', 'size=thumb')
    render(<ProductPhotoThumb full={KEYED} thumb={thumb} alt="foto daikin" />)
    const img = screen.getByRole('img', { name: 'foto daikin' })
    expect(img).toHaveAttribute('src', thumb)
    expect(img).toHaveAttribute('loading', 'lazy')
    for (const name of PRODUCT_PHOTO_CLASS.split(' ')) expect(img.parentElement).toHaveClass(name)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it.each([
    ['path lama', PATH],
    ['Base64 lama', BASE64],
  ])('%s: memakai foto penuh bila tidak ada thumbnail', (_nama, src) => {
    render(<ProductPhotoThumb full={src} alt="foto" />)
    expect(screen.getByRole('img')).toHaveAttribute('src', src)
  })

  it('klik memperbesar foto di popup tanpa membuka tab baru, lalu bisa ditutup', () => {
    const open = jest.spyOn(window, 'open').mockImplementation(() => null)
    render(<ProductPhotoThumb full={BASE64} alt="foto" />)
    fireEvent.click(screen.getByRole('button', { name: 'Perbesar foto' }))
    expect(within(screen.getByRole('dialog')).getByRole('img', { name: 'foto' })).toHaveAttribute('src', BASE64)
    expect(open).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Tutup' })[0])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    open.mockRestore()
  })

  it('tanpa foto: menampilkan keterangan dan tidak merender gambar', () => {
    render(<ProductPhotoThumb alt="foto" />)
    expect(screen.getByText('Tidak ada foto')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('selama dimuat menampilkan "Memuat Gambar", hilang setelah selesai', () => {
    render(<ProductPhotoThumb full={PATH} alt="foto" />)
    expect(screen.getByText('Memuat Gambar')).toBeInTheDocument()
    fireEvent.load(screen.getByRole('img'))
    expect(screen.queryByText('Memuat Gambar')).not.toBeInTheDocument()
  })

  it('popup: "Memuat Gambar" sampai foto penuh selesai, "Gagal memuat gambar" bila gagal', () => {
    render(<ProductPhotoThumb full={BASE64} thumb={PATH} alt="foto" />)
    fireEvent.click(screen.getByRole('button', { name: 'Perbesar foto' }))
    const popup = within(screen.getByRole('dialog'))
    expect(popup.getByText('Memuat Gambar')).toBeInTheDocument()
    fireEvent.error(popup.getByRole('img', { name: 'foto' }))
    expect(popup.getByText('Gagal memuat gambar')).toBeInTheDocument()
  })

  it('gagal dimuat: mengganti gambar dengan keterangan', () => {
    render(<ProductPhotoThumb full={PATH} alt="foto" />)
    fireEvent.error(screen.getByRole('img'))
    expect(screen.getByText('Gagal memuat gambar')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
