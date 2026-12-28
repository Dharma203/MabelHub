import type { Db } from "mongodb";
import { rolesFor } from "@/lib/permissions";

/** Penanda notifikasi portal QMS; halaman, badge sidebar, dan ikon navbar hanya membaca yang bertanda ini. */
export const QMS_PORTAL = "qms";

/** `requestId` + `kind` dipakai halaman notifikasi untuk membuka detail sesuai portal penerima; `link` hanya cadangan. */
type QmsNotification = { title: string; message: string; link: string; requestId: string; kind: "request" | "proposal" };

/** Kirim notifikasi QMS ke banyak user sekaligus; id kosong/ganda dilewati. Gagal kirim tidak boleh membatalkan aksi utama. */
export async function notifyQms(db: Db, userIds: Array<string | null | undefined>, n: QmsNotification) {
  const recipients = [...new Set(userIds.filter((id): id is string => !!id))];
  if (recipients.length === 0) return;
  const now = new Date();
  try {
    await db.collection("notifications").insertMany(
      recipients.map((userId) => ({ userId, ...n, type: "QMS", portal: QMS_PORTAL, isRead: false, createdAt: now, updatedAt: now })),
    );
  } catch (e) {
    console.error("Gagal mengirim notifikasi QMS", e);
  }
}

type Parties = { createdBy?: { userId?: string; role?: string }; assignedTo?: { userId?: string; role?: string } };

/** Leader dari tim yang beranggotakan salah satu `memberIds`. */
export async function teamLeaderIds(db: Db, memberIds: Array<string | null | undefined>): Promise<string[]> {
  const ids = memberIds.filter((id): id is string => !!id);
  if (ids.length === 0) return [];
  const teams = await db.collection("teams").find({ memberIds: { $in: ids } }, { projection: { leaderId: 1, specialistLeaderId: 1 } }).toArray();
  return teams.flatMap((t) => [t.leaderId, t.specialistLeaderId]).map((id) => String(id || "")).filter(Boolean);
}

/** Pihak terkait request: pembuat, penerima tugas (sales), dan leader timnya. */
export async function requestPartyIds(db: Db, doc: object): Promise<string[]> {
  const { createdBy, assignedTo } = doc as Parties;
  const owners = [createdBy, assignedTo].flatMap((u) => (u?.userId ? [u.userId] : []));
  return [...new Set([...owners, ...(await teamLeaderIds(db, owners))])];
}

/** Admin Specialist yang sudah mengambil kategori request (klaim) atau memimpin pengerjaannya. */
export function claimantIds(doc: object): string[] {
  const { claims, takenByAdminId } = doc as { claims?: Record<string, { userId?: string } | undefined>; takenByAdminId?: string | null };
  const ids = [...Object.values(claims ?? {}).map((c) => c?.userId), takenByAdminId];
  return [...new Set(ids.filter((id): id is string => !!id))];
}

/** Beri tahu pihak terkait request (termasuk Admin Specialist yang mengerjakannya), kecuali pelakunya sendiri. */
export async function notifyRequestParties(db: Db, doc: object, actorId: string | undefined, n: Omit<QmsNotification, "kind"> & { kind?: QmsNotification["kind"] }) {
  const ids = [...new Set([...(await requestPartyIds(db, doc)), ...claimantIds(doc)])].filter((id) => id !== actorId);
  await notifyQms(db, ids, { kind: "request", ...n });
}

/** User admin e-proc (penerima task baru/revisi). */
export async function eprocAdminIds(db: Db): Promise<string[]> {
  const admins = await db
    .collection("users")
    .find({ role: { $in: [...rolesFor("notify.eprocAdmins")] } }, { projection: { _id: 1 } })
    .toArray();
  return admins.map((a) => String(a._id));
}

/** `?portal=qms` membatasi query notifikasi ke portal QMS; tanpa parameter, perilaku lama (menu notifikasi portal lama). */
export function portalFilter(req: Request): { portal?: string } {
  return new URL(req.url).searchParams.get("portal") === QMS_PORTAL ? { portal: QMS_PORTAL } : {};
}

type Portal = "specialist" | "sales" | "leader";

/** Tujuan klik notifikasi: halaman detail request/usulan di portal penerima; null bila portalnya tidak punya halaman itu. */
export function notificationHref(
  portal: Portal,
  n: { requestId?: string; kind?: string },
): string | null {
  if (!n.requestId) return null;
  const id = encodeURIComponent(n.requestId);
  const proposal = n.kind === "proposal";
  // Sales: daftar tabel dengan baris terkait langsung terbuka.
  if (portal === "sales") return proposal ? `/qms/sales/usulan?open=${id}` : `/qms/sales/eproc?open=${id}`;
  if (portal === "leader") return proposal ? `/qms/leader/approval-usulan/${id}` : `/qms/leader/approval-request/${id}`;
  return proposal ? null : `/qms/new-task/${id}`;
}
