import {
  PRODUCT_SPEC_REGISTRY,
  buildRegistryFromMappings,
  findSubCategoryConfig,
} from '@/lib/katalog-specs'

describe('katalog-specs registry dari category-mappings', () => {
  it('memiliki tepat 4 grup dan total 106 sub-kategori', () => {
    expect(PRODUCT_SPEC_REGISTRY.map((g) => g.name)).toEqual([
      'Elektronik',
      'Meubelair',
      'Main Product',
      'Other Product',
    ])

    const totalSub = PRODUCT_SPEC_REGISTRY.reduce(
      (sum, g) => sum + g.subcategories.length,
      0,
    )
    expect(totalSub).toBe(106)
  })

  it('menjaga id sub-kategori unik di setiap grup dan mempertahankan Monitor PC', () => {
    for (const group of PRODUCT_SPEC_REGISTRY) {
      const ids = group.subcategories.map((s) => s.id)
      expect(new Set(ids).size).toBe(ids.length)
    }

    const elektronik = PRODUCT_SPEC_REGISTRY.find((g) => g.id === 'elektronik')
    expect(elektronik).toBeDefined()
    expect(elektronik?.subcategories.some((s) => s.id === 'monitor-pc' && s.name === 'Monitor PC')).toBe(true)
    expect(findSubCategoryConfig('elektronik', 'monitor-pc').name).toBe('Monitor PC')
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
      { subKategori: 'WEBCAM', group: 'ELEKTRONIK' },
      { subKategori: 'ACCESS POINT', group: 'ELEKTRONIK' },
      { subKategori: 'access point', group: 'ELEKTRONIK' },
      { subKategori: 'SOFA', group: 'MEUBELAIR' },
    ])

    expect(built).toHaveLength(2)
    expect(built[0].id).toBe('elektronik')
    expect(built[0].subcategories.map((s) => s.name)).toEqual(['ACCESS POINT', 'WEBCAM'])
    expect(built[1].id).toBe('meubelair')
    expect(built[1].subcategories.map((s) => s.name)).toEqual(['SOFA'])
  })
})
