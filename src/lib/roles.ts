export const ROLES = [
  'SUPERADMIN',
  'ADMIN', // legacy: belum dipetakan (keputusan: dibiarkan dulu)
  'LEADER_PROJECT',
  'LEADER',
  'SALES',
  'TELEMARKETING',
  'ADMIN SALES', // TODO 2c: rename ke ADMIN_SALES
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
  "ELEKTRONIK",
  "MAIN_PRODUCT",
  "OTHER_PRODUCT",
] as const;
export type SpecialistCategory = (typeof SPECIALIST_CATEGORIES)[number];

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