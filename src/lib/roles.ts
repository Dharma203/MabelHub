export const ROLE_LABELS: Record<Role, string> = {
  SUPERADMIN: "Superadmin",
  ADMIN: "Admin",
  LEADER_PROJECT: "Leader Project",
  LEADER_SALES: "Leader Sales",
  LEADER_SPECIALIST: "Leader Specialist",
  SALES: "Sales",
  TELEMARKETING: "Telemarketing",
  ADMIN_SALES: "Admin Sales",
  ADMIN_SPECIALIST: "Admin Specialist",
  ADMIN_PROCUREMENT: "Admin Procurement",
  ADMIN_PURCHASING: "Admin Purchasing",
  PURCHASING: "Purchasing",
};

export const ROLES = [
  'SUPERADMIN',
  'ADMIN', // legacy: belum dipetakan (keputusan: dibiarkan dulu)
  'LEADER_PROJECT',
  'LEADER_SALES',
  'LEADER_SPECIALIST',
  'SALES',
  'TELEMARKETING',
  'ADMIN_SALES', 
  'ADMIN_SPECIALIST',
  'ADMIN_PROCUREMENT',
  'ADMIN_PURCHASING',
  'PURCHASING',
] as const

export type Role = (typeof ROLES)[number]

/** Dua jenis Leader: Specialist (approval, hak lama Leader) dan Sales (hanya lihat, kecuali E-Procurement dan Usulan Sales). */
export const LEADER_ROLES = ['LEADER_SALES', 'LEADER_SPECIALIST'] as const

export function isLeaderRole(role: unknown): role is (typeof LEADER_ROLES)[number] {
  return role === 'LEADER_SALES' || role === 'LEADER_SPECIALIST'
}

/** Isi portal QMS Leader Sales juga dipakai Admin Sales (menu, dashboard, halaman, dan tampilan detail). */
export function isLeaderSalesPortal(role: unknown): boolean {
  return role === 'LEADER_SALES' || role === 'ADMIN_SALES'
}

/** Superadmin dan Leader Sales boleh membuka semua halaman; yang menulis tetap dibatasi di server. */
export function hasSuperView(role: unknown): boolean {
  return role === 'SUPERADMIN' || role === 'LEADER_SALES'
}

export function isRole(value: unknown): value is Role {
  return (
    typeof value === 'string' && (ROLES as readonly string[]).includes(value)
  )
}

export const SPECIALIST_CATEGORIES = [
  "MEUBELAIR",
  "ELEKTRONIK_HOME_USE",
  "ELEKTRONIK_OFFICE",
  "ELEKTRONIK_INSTALASI",
  "MAIN_PRODUCT_DAN_LAINNYA",
] as const;
export type BuiltinCategory = (typeof SPECIALIST_CATEGORIES)[number];
/** Kategori bawaan, atau kategori tambahan yang dibuat di menu Category. */
export type SpecialistCategory = BuiltinCategory | (string & {});

// PIC utama harus tepat pada kategori; cakupan keluarga hanya berlaku untuk PIC backup.
export const ELEKTRONIK_FAMILY: readonly SpecialistCategory[] = [
  "ELEKTRONIK_HOME_USE",
  "ELEKTRONIK_OFFICE",
  "ELEKTRONIK_INSTALASI",
];

export function backupFamily(group: SpecialistCategory): readonly SpecialistCategory[] {
  return ELEKTRONIK_FAMILY.includes(group) ? ELEKTRONIK_FAMILY : [group];
}

export const CATEGORY_LABELS: Record<BuiltinCategory, string> = {
  MEUBELAIR: "Meubelair",
  ELEKTRONIK_HOME_USE: "Elektronik - Home Use",
  ELEKTRONIK_OFFICE: "Elektronik - Office",
  ELEKTRONIK_INSTALASI: "Elektronik - Instalasi",
  MAIN_PRODUCT_DAN_LAINNYA: "Main Product + Lainnya",
};

/** Kategori katalog hasil pemecahan "Main Product + Lainnya"; keduanya tetap satu kategori (kunci) di form dan admin. */
export const CATALOG_MAIN_LABEL = "Main Product";
export const CATALOG_LAINNYA_LABEL = "Lainnya";

/** Kunci kategori form untuk label katalog Main Product / Lainnya; selain itu undefined. */
export function categoryKeyOfCatalogLabel(label: string): "MAIN_PRODUCT_DAN_LAINNYA" | undefined {
  const l = label.trim().toLowerCase();
  return [CATALOG_MAIN_LABEL, CATALOG_LAINNYA_LABEL, CATEGORY_LABELS.MAIN_PRODUCT_DAN_LAINNYA].some((x) => x.toLowerCase() === l)
    ? "MAIN_PRODUCT_DAN_LAINNYA"
    : undefined;
}

/** Merek Main Product pada nama produk. Samakan dengan MAIN_PRODUCT_NAME di scripts/inaproc-classify.cjs. */
const MAIN_PRODUCT_NAME = /\b(hde|mabo|mobo)\b/i;

/** Kategori katalog lama "Main Product + Lainnya" dipecah: nama produk memuat HDe/Mabo/Mobo = Main Product, selebihnya Lainnya. */
export function catalogCategoryFor(kategori: string, namaProduk: string): string {
  if (kategori.trim().toLowerCase() !== CATEGORY_LABELS.MAIN_PRODUCT_DAN_LAINNYA.toLowerCase()) return kategori;
  return MAIN_PRODUCT_NAME.test(namaProduk) ? CATALOG_MAIN_LABEL : CATALOG_LAINNYA_LABEL;
}

/** Label tampilan; kategori tambahan diturunkan dari kuncinya (ALAT_TULIS -> Alat Tulis). */
export function categoryLabel(key: string): string {
  if (key in CATEGORY_LABELS) return CATEGORY_LABELS[key as BuiltinCategory];
  return key
    .split("_")
    .map((w) => (w.length <= 3 ? w : w[0] + w.slice(1).toLowerCase()))
    .join(" ");
}

/** Nama yang diketik -> kunci kategori (huruf besar, dipisah garis bawah). */
export function toCategoryKey(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function parseRole(input: unknown): Role | null {
  if (typeof input !== "string") return null;
  const r = input.toUpperCase().trim();
  return isRole(r) ? r : null;
}

// null = ada nilai yang tidak dikenal; [] = kosong
export function parseSpecialistCategories(
  input: unknown,
  allowed: readonly string[] = SPECIALIST_CATEGORIES,
): SpecialistCategory[] | null {
  if (!Array.isArray(input)) return null;
  const items = [...new Set(input.map((v) => String(v).toUpperCase().trim()))];
  const valid = items.filter((v): v is SpecialistCategory => 
  allowed.includes(v),
); 
return valid.length === items.length ? valid : null;
}