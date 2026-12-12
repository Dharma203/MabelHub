import { fireEvent, render, screen } from '@testing-library/react'
import { ProductPhotoThumb } from '@/components/ui/product-photo-thumb'

const BASE64 = 'data:image/png;base64,aGVsbG8='
const PATH = '/api/uploads/e-procurement/req-daikin.png'
const KEYED = '/api/e-procurement/requests/REQ-1/photo?brand=daikin&size=full&v=abc'

describe('ProductPhotoThumb', () => {
  it('foto storage: menampilkan thumbnail, tautan ke foto penuh, lazy', () => {
    const thumb = KEYED.replace('size=full', 'size=thumb')
    render(<ProductPhotoThumb full={KEYED} thumb={thumb} alt="foto daikin" />)
    const img = screen.getByRole('img', { name: 'foto daikin' })
    expect(img).toHaveAttribute('src', thumb)
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(screen.getByRole('link')).toHaveAttribute('href', KEYED)
    expect(screen.getByRole('link')).toHaveAttribute('target', '_blank')
  })

  it.each([
    ['path lama', PATH],
    ['Base64 lama', BASE64],
  ])('%s: memakai foto penuh bila tidak ada thumbnail', (_nama, src) => {
    render(<ProductPhotoThumb full={src} alt="foto" />)
    expect(screen.getByRole('img')).toHaveAttribute('src', src)
  })

  it('Base64 dibuka di tab baru sebagai blob', () => {
    const open = jest.spyOn(window, 'open').mockImplementation(() => null)
    URL.createObjectURL = jest.fn(() => 'blob:foto')
    render(<ProductPhotoThumb full={BASE64} alt="foto" />)
    fireEvent.click(screen.getByRole('link'))
    expect(open).toHaveBeenCalledWith('blob:foto', '_blank', 'noopener')
    open.mockRestore()
  })

  it('tanpa foto: menampilkan keterangan dan tidak merender gambar', () => {
    render(<ProductPhotoThumb alt="foto" />)
    expect(screen.getByText('Tidak ada foto')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('gagal dimuat: mengganti gambar dengan placeholder', () => {
    render(<ProductPhotoThumb full={PATH} alt="foto" />)
    fireEvent.error(screen.getByRole('img'))
    expect(screen.getByText('Foto tidak dapat dimuat')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
