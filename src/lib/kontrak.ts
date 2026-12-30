/** Aturan murni menu Kontrak di QMS (data collection `procurements`). Dipakai API dan halaman. */
import { requestSalesOf } from "@/lib/quotation";

export const KONTRAK_ROLES = ["SALES", "LEADER_SALES"] as const;
export const canSeeKontrak = (role: unknown) => (KONTRAK_ROLES as readonly unknown[]).includes(role);

export const MAX_DOC_BYTES = 2 * 1024 * 1024;

const ZIP = [0x50, 0x4b];
const OLE = [0xd0, 0xcf, 0x11, 0xe0];
const FILE_TYPES: Record<string, { contentType: string; magic: number[] }> = {
  jpg: { contentType: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  jpeg: { contentType: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  png: { contentType: "image/png", magic: [0x89, 0x50, 0x4e, 0x47] },
  webp: { contentType: "image/webp", magic: [0x52, 0x49, 0x46, 0x46] },
  pdf: { contentType: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] },
  doc: { contentType: "application/msword", magic: OLE },
  docx: { contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: ZIP },
  xls: { contentType: "application/vnd.ms-excel", magic: OLE },
  xlsx: { contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: ZIP },
};

export const DOC_ACCEPT = Object.keys(FILE_TYPES).map((ext) => `.${ext}`).join(",");

/** Jenis file menurut ekstensi, hanya bila byte awalnya cocok. */
export function detectDocType(name: string, bytes: Uint8Array): string | null {
  const type = FILE_TYPES[name.split(".").pop()?.toLowerCase() ?? ""];
  return type && type.magic.every((b, i) => bytes[i] === b) ? type.contentType : null;
}

/** Nama file aman untuk dipakai di object key. */
export const safeFileName = (name: string) => name.replace(/[^\w.\- ()]+/g, "_").slice(-120);

export type ProjectDocumentation = {
  docId: string;
  name: string;
  key: string;
  url: string;
  contentType: string;
  size: number;
  uploadedAt: Date;
  uploadedBy: { userId: string; name: string };
};

export const sphNumbersOf = (doc: { sphNumbers?: string[] | null; sphNumber?: string | null }): string[] =>
  doc.sphNumbers?.length ? doc.sphNumbers : doc.sphNumber ? [doc.sphNumber] : [];

type OwnerRequest = Parameters<typeof requestSalesOf>[0] & { usulanSales?: { sales?: { userId?: string; fullName?: string } } };

/** Sales pemilik satu SPH: SPH Mandiri milik sales usulannya, selainnya pemilik request. */
export function sphOwner(perusahaan: string, request: OwnerRequest): { userId: string; name: string } {
  const sales = perusahaan.startsWith("sales:") ? request.usulanSales?.sales : undefined;
  if (sales?.userId) return { userId: sales.userId, name: sales.fullName ?? "" };
  const { userId, name } = requestSalesOf(request);
  return { userId, name };
}

export type KontrakRow = {
  _id: string;
  code: string;
  judul: string;
  requestor: string;
  instansi: string;
  status: string;
  kontrak: { nomor: string; tanggal: string } | null;
  sph: { number: string; company: string; penerbit: string; requestId: string; issuedAt: string | null }[];
  documents: { docId: string; name: string; url: string; contentType: string; uploadedAt: string; uploadedBy: string }[];
};
