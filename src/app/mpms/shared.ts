import type { BadgeTone } from "@/components/ui/tone-badge";
import { isRecord } from "@/lib/json";
import { PURCHASING_ROLES } from "@/lib/purchase-letter";
import {
  PROCUREMENT_APPROVER_ROLES,
  PROCUREMENT_ROLES,
  approvalView,
  type Costing,
  type NegotiationStatus,
  type PriceHistory,
  type PrStatus,
  type Procurement,
  type RequestStatus,
} from "@/lib/procurement";

/** Bentuk JSON dari API: tanggal menjadi string. */
export type Json<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Json<U>[]
    : T extends object
      ? { [K in keyof T]: Json<T[K]> }
      : T;

export type Project = Omit<Json<Procurement>, "history"> & { _id: string; costing: Costing };
export type ProjectDetail = Json<Procurement> & { _id: string; costing: Costing };
export type Config = { minMarginPct: number | null };
export type Source = {
  number: string;
  requestId: string;
  requestor: string;
  pemohon: string;
  lokasi: string;
  tanggalSubmit: string;
  deadlineUsulan: string;
  sphIssuedAt: string;
  released: boolean;
};
export type SphRow = {
  number: string;
  issuedAt: string;
  instansi: string;
  /** SPH dengan nilai sama boleh digabung dalam satu proyek. */
  group: string;
  /** Kunci perusahaan penerbit (bendera). */
  company: string;
  sales: { userId: string; name: string };
  released: boolean;
  procurementId: string | null;
};
export type Activity = Json<PriceHistory> & { procurementId: string; code: string };
export type Workspace = { data: Project[]; sph: SphRow[]; history: Activity[]; config: Config; marketing: { userId: string; name: string }[] };

export const NEGOTIATION_TONES: Record<NegotiationStatus, BadgeTone> = {
  BELUM: "todo",
  NEGOSIASI: "progress",
  DEAL: "completed",
  BATAL: "cancelled",
};
export const REQUEST_TONES: Record<RequestStatus, BadgeTone> = {
  PENDING: "pending",
  APPROVED: "completed",
  REJECTED: "cancelled",
  CANCELLED: "cancelled",
};
export const PR_TONES: Record<PrStatus, BadgeTone> = {
  DRAFT: "todo",
  MENUNGGU_PERSETUJUAN: "pending",
  DISETUJUI: "completed",
  DITOLAK: "cancelled",
  DIBATALKAN: "cancelled",
};

export type SphApproval = {
  number: string;
  requestId: string;
  instansi: string;
  issuedAt: string;
  items: { nama: string; qty: number; harga: number }[];
  total: number;
  disetujui: { by: string; at: string } | null;
};
export type Approvals = Json<ReturnType<typeof approvalView>> & { sph: SphApproval[] };

export const APPROVAL_PATH = "/mpms/persetujuan";
export const LETTER_PATH = "/mpms/surat";
export const canPurchase = (role: string) => (PURCHASING_ROLES as readonly string[]).includes(role);
export const canApprove = (role: string) => (PROCUREMENT_APPROVER_ROLES as readonly string[]).includes(role);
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

export const projectHref = (id: string, tab?: string) => `/mpms/${id}${tab ? `?tab=${tab}` : ""}`;
