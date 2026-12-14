import { isRecord } from "@/lib/json";
import { PROCUREMENT_ROLES, type Costing, type Procurement } from "@/lib/procurement";

/** Bentuk JSON dari API: tanggal menjadi string. */
export type Json<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Json<U>[]
    : T extends object
      ? { [K in keyof T]: Json<T[K]> }
      : T;

export type ProcurementDetail = Json<Procurement> & { _id: string; costing: Costing };

export const canOpen = (role: string) => (PROCUREMENT_ROLES as readonly string[]).includes(role);

/** Melempar pesan error dari API agar bisa langsung ditampilkan. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const json: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(isRecord(json) && typeof json.error === "string" ? json.error : "Permintaan gagal");
  }
  return json as T;
}

export const send = (method: "POST" | "PATCH", body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const percent = (value: number | null) => (value === null ? "-" : `${value.toLocaleString("id-ID")}%`);
