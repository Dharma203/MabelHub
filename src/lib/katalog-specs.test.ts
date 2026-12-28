import {
  PRODUCT_SPEC_REGISTRY,
  buildRegistryFromMappings,
  findSubCategoryConfig,
} from '@/lib/katalog-specs'
import { backupFamily } from '@/lib/roles'

describe('katalog-specs registry dari category-mappings', () => {
  it('mengizinkan backup lintas sub-grup Elektronik saja', () => {
    expect(backupFamily('ELEKTRONIK_HOME_USE')).toEqual([
      'ELEKTRONIK_HOME_USE',
      'ELEKTRONIK_OFFICE',
      'ELEKTRONIK_INSTALASI',
    ])
    expect(backupFamily('MAIN_PRODUCT_DAN_LAINNYA')).toEqual(['MAIN_PRODUCT_DAN_LAINNYA'])
  })

  it('memiliki 6 kategori terpakai (Main Product dan Lainnya terpisah) dengan sub-kategori yang sama', () => {
    expect(PRODUCT_SPEC_REGISTRY.map((g) => g.name)).toEqual([
      'Elektronik - Home Use',
      'Elektronik - Office',
      'Elektronik - Instalasi',
      'Meubelair',
      'Main Product',
      'Lainnya',
    ])

    const totalSub = PRODUCT_SPEC_REGISTRY.reduce(
      (sum, g) => sum + g.subcategories.length,
      0,
    )
    const main = PRODUCT_SPEC_REGISTRY.find((g) => g.name === 'Main Product')!
    const lainnya = PRODUCT_SPEC_REGISTRY.find((g) => g.name === 'Lainnya')!
    expect(lainnya.subcategories).toEqual(main.subcategories)
    expect(totalSub - main.subcategories.length).toBe(106)
  })

  it('menjaga id sub-kategori unik di setiap grup dan mempertahankan Monitor PC', () => {
    for (const group of PRODUCT_SPEC_REGISTRY) {
      const ids = group.subcategories.map((s) => s.id)
      expect(new Set(ids).size).toBe(ids.length)
    }

    const elektronikOffice = PRODUCT_SPEC_REGISTRY.find((g) => g.id === 'elektronik-office')
    expect(elektronikOffice).toBeDefined()
    expect(elektronikOffice?.subcategories.some((s) => s.id === 'monitor-pc' && s.name === 'Monitor PC')).toBe(true)
    expect(findSubCategoryConfig('elektronik-office', 'monitor-pc').name).toBe('Monitor PC')
  })

  it('mengisi informasiUtama dan informasiLainnya non-kosong untuk semua 106 sub-kategori', () => {
    for (const group of PRODUCT_SPEC_REGISTRY) {
      for (const sub of group.subcategories) {
        expect(sub.informasiUtama.length).toBeGreaterThan(0)
        expect(sub.informasiLainnya.length).toBeGreaterThan(0)
      }
    }
  })

  it('mengurutkan sub-kategori secara alfabetis dan mendeduplikasi key yang sama', () => {
    const built = buildRegistryFromMappings([
      { subKategori: 'WEBCAM', group: 'ELEKTRONIK_HOME_USE' },
      { subKategori: 'ACCESS POINT', group: 'ELEKTRONIK_INSTALASI' },
      { subKategori: 'access point', group: 'ELEKTRONIK_INSTALASI' },
      { subKategori: 'SOFA', group: 'MEUBELAIR' },
    ])

    expect(built).toHaveLength(3)
    expect(built[0].id).toBe('elektronik-home-use')
    expect(built[0].subcategories.map((s) => s.name)).toEqual(['WEBCAM'])
    expect(built[1].id).toBe('elektronik-instalasi')
    expect(built[1].subcategories.map((s) => s.name)).toEqual(['ACCESS POINT'])
    expect(built[2].id).toBe('meubelair')
    expect(built[2].subcategories.map((s) => s.name)).toEqual(['SOFA'])
  })
})
