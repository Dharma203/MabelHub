/** Master wilayah: kabupaten/kota (`location`) dan provinsinya (`province`). */
import type { ObjectId } from "mongodb";

export const LOCATION_COLLECTION = "location";
export const PROVINCE_COLLECTION = "province";

type AuditFields = {
  created_at: Date;
  created_by: string;
  updated_at: Date | null;
  updated_by: string | null;
  deleted_at: Date | null;
  deleted_by: string | null;
};

export type ProvinceDoc = AuditFields & { _id: ObjectId; name: string };

export type LocationDoc = AuditFields & { _id: ObjectId; kode: string; name: string; province_id: ObjectId };

export type LocationOption = {
  id: string;
  kode: string;
  name: string;
  province: { id: string; name: string };
  /** "Kota Bandung, Provinsi Jawa Barat" */
  label: string;
};

/** "KABUPATEN ACEH BARAT" -> "Kabupaten Aceh Barat"; singkatan DKI tetap kapital. */
export const titleCaseWilayah = (text: string) =>
  text.toLowerCase().replace(/(^|[\s\-/(])([a-z]+)/g, (_, sep: string, word: string) => sep + (word === "dki" ? "DKI" : word[0].toUpperCase() + word.slice(1)));

export function toLocationOptions(
  locations: readonly Pick<LocationDoc, "_id" | "kode" | "name" | "province_id">[],
  provinces: readonly Pick<ProvinceDoc, "_id" | "name">[],
): LocationOption[] {
  const names = new Map(provinces.map((p) => [String(p._id), p.name]));
  return locations.map((l) => {
    const province = names.get(String(l.province_id)) ?? "";
    return {
      id: String(l._id),
      kode: l.kode,
      name: l.name,
      province: { id: String(l.province_id), name: province },
      label: province ? `${l.name}, Provinsi ${province}` : l.name,
    };
  });
}
