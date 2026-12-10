export const ROLE_LABELS: Record<Role, string> = {
  SUPERADMIN: "Superadmin",
  ADMIN: "Admin",
  LEADER_PROJECT: "Leader Project",
  LEADER: "Leader",
  SALES: "Sales",
  TELEMARKETING: "Telemarketing",
  ADMIN_SALES: "Admin Sales",
  ADMIN_SPECIALIST: "Admin Specialist",
  ADMIN_PROCUREMENT: "Admin Procurement",
  PURCHASING: "Purchasing",
};

export const CATEGORY_LABELS: Record<SpecialistCategory, string> = {
  MEUBELAIR: "Meubelair",
  ELEKTRONIK_OFFICE: "Elektronik Office",
  ELEKTRONIK_HOME_USE: "Elektronik Home Use",
  ELEKTRONIK_INSTALASI: "Elektronik Instalasi",
  MAIN_PRODUCT: "Main Product",
  OTHER_PRODUCTS: "Other Product",
};


export const ROLES = [
  'SUPERADMIN',
  'ADMIN', // legacy: belum dipetakan (keputusan: dibiarkan dulu)
  'LEADER_PROJECT',
  'LEADER',
  'SALES',
  'TELEMARKETING',
  'ADMIN_SALES', 
  'ADMIN_SPECIALIST',
  'ADMIN_PROCUREMENT',
  'PURCHASING',
] as const

export type Role = (typeof ROLES)[number]

export function isRole(value: unknown): value is Role {
  return (
    typeof value === 'string' && (ROLES as readonly string[]).includes(value)
  )
}

export const SPECIALIST_CATEGORIES = [
  "MEUBELAIR",
  "ELEKTRONIK_OFFICE",
  "ELEKTRONIK_HOME_USE",
  "ELEKTRONIK_INSTALASI",
  "MAIN_PRODUCT",
  "LAINNYA_MAIN_PRODUCT",
  "OTHER_PRODUCTS",
] as const;
export type SpecialistCategory = (typeof SPECIALIST_CATEGORIES)[number];

// PIC utama harus tepat pada kategori; cakupan keluarga hanya berlaku untuk PIC backup.
export const ELEKTRONIK_FAMILY: readonly SpecialistCategory[] = [
  "ELEKTRONIK_HOME_USE",
  "ELEKTRONIK_OFFICE",
  "ELEKTRONIK_INSTALASI",
];

export function backupFamily(group: SpecialistCategory): readonly SpecialistCategory[] {
  return ELEKTRONIK_FAMILY.includes(group) ? ELEKTRONIK_FAMILY : [group];
}

export const CATEGORY_LABELS: Record<SpecialistCategory, string> = {
  MEUBELAIR: "Meubelair",
  ELEKTRONIK_HOME_USE: "Elektronik - Home Use",
  ELEKTRONIK_OFFICE: "Elektronik - Office",
  ELEKTRONIK_INSTALASI: "Elektronik - Instalasi",
  MAIN_PRODUCT: "Main Product",
  LAINNYA_MAIN_PRODUCT: "Lainnya & Main Product",
  OTHER_PRODUCTS: "Other Products",
};

export function parseRole(input: unknown): Role | null {
  if (typeof input !== "string") return null;
  const r = input.toUpperCase().trim();
  return isRole(r) ? r : null;
}

// null = ada nilai yang tidak dikenal; [] = kosong
export function parseSpecialistCategories(input: unknown): SpecialistCategory[] | null {
  if (!Array.isArray(input)) return null;
  const items = [...new Set(input.map((v) => String(v).toUpperCase().trim()))];
  const valid = items.filter((v): v is SpecialistCategory => 
  (SPECIALIST_CATEGORIES as readonly string[]).includes(v),
); 
return valid.length === items.length ? valid : null;
}