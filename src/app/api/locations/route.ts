import { NextResponse } from "next/server";

import { assertLoggedIn } from "@/lib/auth-server";
import {
  LOCATION_COLLECTION,
  PROVINCE_COLLECTION,
  toLocationOptions,
  type LocationDoc,
  type ProvinceDoc,
} from "@/lib/location";
import clientPromise, { getDbName } from "@/lib/mongodb";

/** Seluruh kabupaten/kota aktif untuk dropdown (ratusan baris, tanpa paginasi). */
export async function GET(req: Request) {
  const gate = assertLoggedIn(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  try {
    const db = (await clientPromise).db(getDbName());
    const [locations, provinces] = await Promise.all([
      db
        .collection<LocationDoc>(LOCATION_COLLECTION)
        .find({ deleted_at: null }, { projection: { _id: 1, kode: 1, name: 1, province_id: 1 } })
        .sort({ kode: 1 })
        .toArray(),
      db
        .collection<ProvinceDoc>(PROVINCE_COLLECTION)
        .find({ deleted_at: null }, { projection: { _id: 1, name: 1 } })
        .toArray(),
    ]);
    return NextResponse.json({ data: toLocationOptions(locations, provinces) });
  } catch (error) {
    console.error("GET /api/locations", error);
    return NextResponse.json({ error: "Gagal memuat data lokasi" }, { status: 500 });
  }
}
