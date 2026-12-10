import type { Db } from "mongodb";
import { withKategori } from "@/lib/category-mapping";
import { CLOSED_STATUSES, normalizeStatus } from "@/lib/e-procurement-status";
import type { SpecialistCategory } from "@/lib/roles";
import { addBusinessHours } from "@/lib/sph/model";
import { toObjectId } from "@/lib/api-helpers";

/**
 * Klaim per kategori (group) pada satu request: satu Admin Specialist per kategori,
 * dan timer drafting dihitung per kategori sejak request dibuka.
 * Field `takenBy*`, `takenAt`, `draftingStartedAt` di dokumen hanya ringkasan
 * klaim pertama untuk kompatibilitas pembaca lama.
 */
export type ClaimStatus = "Drafting" | "Hold" | "Cancel";

export type CategoryClaim = {
  userId: string;
  fullName: string;
  takenAt: Date;
  draftingStartedAt: Date | null;
  /** Status kategori ini; kosong berarti Drafting bila sudah dibuka (ada timer). */
  status?: ClaimStatus;
};

export type Claims = Partial<Record<SpecialistCategory, CategoryClaim>>;

/**
 * Status satu kategori: Masuk, Drafting, Hold, Cancel, atau status request
 * (Done/Proses) bila kategori tanpa klaim mengikuti status request.
 */
export type CategoryStatus = string;

/**
 * Status satu kategori. Klaim tanpa status dan tanpa timer = Masuk (baru diklaim,
 * belum dibuka). Kategori tanpa klaim memakai `fallback`.
 */
export function categoryStatus(
  claims: Claims,
  g: SpecialistCategory,
  fallback: CategoryStatus = "Masuk",
): CategoryStatus {
  const c = claims[g];
  if (!c) return fallback;
  return c.status ?? (c.draftingStartedAt ? "Drafting" : "Masuk");
}

/**
 * Status request dari status semua kategori: Drafting bila ada kategori yang
 * dikerjakan, Hold bila ada yang ditahan, Masuk bila masih ada yang belum dibuka,
 * selain itu Cancel.
 */
export function requestStatusFromClaims(
  groups: readonly SpecialistCategory[],
  statusOf: (g: SpecialistCategory) => CategoryStatus,
): CategoryStatus {
  const states = groups.map(statusOf);
  if (states.includes("Drafting")) return "Drafting";
  if (states.includes("Hold")) return "Hold";
  if (states.length === 0 || states.includes("Masuk")) return "Masuk";
  return "Cancel";
}

/** groups = null untuk SUPERADMIN/ADMIN dan role lain: tanpa batasan kategori. */
export type Viewer = {
  userId: string;
  fullName: string;
  groups: SpecialistCategory[] | null;
  /** Kategori yang boleh dilihat (termasuk backup); default sama dengan groups. */
  viewGroups?: SpecialistCategory[] | null;
};

export type ClaimResult =
  | { ok: true; doc: Record<string, unknown> }
  | { ok: false; status: number; error: string };

const fail = (status: number, error: string): ClaimResult => ({
  ok: false,
  status,
  error,
});

/** Kategori yang punya barang di request, tanpa duplikat. */
export async function requestGroups(
  db: Db,
  items: Array<{ subKategori?: string }>,
): Promise<SpecialistCategory[]> {
  const tagged = await withKategori(db, items);
  // `kategori` berasal dari pemetaan yang sudah divalidasi; kosong = belum dipetakan.
  return [...new Set(tagged.map((it) => it.kategori))].filter(Boolean);
}

/** Kategori dari item yang sudah diberi `kategori` oleh scopeItems. */
function taggedGroups(items: Array<{ kategori?: string | null }>): SpecialistCategory[] {
  return [...new Set(items.map((it) => it.kategori ?? ""))].filter(Boolean);
}

function earliest(dates: Array<Date | null | undefined>): Date | null {
  let min: Date | null = null;
  for (const d of dates) {
    if (d && (!min || d.getTime() < min.getTime())) min = d;
  }
  return min;
}

/** Klaim tersimpan di dokumen request; dokumen tanpa field ini dianggap kosong. */
function claimsOf(doc: object): Claims {
  if (!("claims" in doc)) return {};
  const raw = doc.claims;
  if (typeof raw !== "object" || raw === null) return {};
  // Hanya claimRequest yang menulis field ini, jadi bentuknya sudah dijamin.
  const claims = raw as Claims;
  return claims;
}

/**
 * Tampilan klaim untuk satu penampil. Admin Specialist hanya melihat klaim
 * miliknya sebagai ringkasan (pengambil, waktu ambil, timer); penampil tanpa
 * batasan melihat klaim pertama dan waktu paling awal dari semua kategori.
 * Field `claims` selalu memuat semua klaim yang boleh dilihat penampil.
 * `categoryStatuses` = status tiap kategori request yang ada di cakupan penampil;
 * `viewerStatus` = status request untuk penampil (ADMIN: status request,
 * specialist: dihitung dari kategori miliknya atau yang dia klaim).
 * `viewOnly` = specialist hanya melihat sebagai backup; `editableGroups` =
 * kategori yang barangnya boleh dia ubah (null = semua).
 */
export function withViewerClaims<T extends object>(
  doc: T,
  viewer: Viewer,
) {
  const claims = claimsOf(doc);
  const visible = Object.entries(claims)
    .filter(([g]) => {
      const seen = viewer.viewGroups ?? viewer.groups;
      return seen === null || seen.includes(g as SpecialistCategory);
    })
    .map(([group, c]) => ({ group, ...(c as CategoryClaim) }));
  const shown =
    viewer.groups === null
      ? visible
      : visible.filter((c) => c.userId === viewer.userId);
  const lead = shown[0] ?? null;

  const statusUsulan = normalizeStatus("statusUsulan" in doc ? doc.statusUsulan : null);
  const cats =
    "items" in doc && Array.isArray(doc.items)
      ? taggedGroups(doc.items as Array<{ kategori?: string | null }>)
      : [];
  // ADMIN: kategori tanpa klaim mengikuti status request yang diubah langsung.
  const fallback = viewer.groups === null ? statusUsulan : "Masuk";
  const categoryStatuses = Object.fromEntries(
    cats.map((g) => [g, categoryStatus(claims, g, fallback)]),
  );
  // Kategori yang menjadi tanggung jawab penampil: miliknya, atau yang dia klaim sebagai backup.
  const mine = cats.filter(
    (g) => viewer.groups?.includes(g) || claims[g]?.userId === viewer.userId,
  );
  const viewerStatus =
    viewer.groups === null
      ? statusUsulan
      : requestStatusFromClaims(mine.length ? mine : cats, (g) => categoryStatus(claims, g));
  // Tombol Open di list: request belum dibuka (ADMIN) atau ada kategori viewer yang belum dibuka dan tidak dipegang admin lain.
  const closed = (CLOSED_STATUSES as readonly string[]).includes(statusUsulan);
  const openable =
    !closed &&
    (viewer.groups === null
      ? statusUsulan === "Masuk"
      : mine.some((g) => {
          const c = claims[g];
          return c ? c.userId === viewer.userId && categoryStatus(claims, g) === "Masuk" : true;
        }));

  return {
    ...doc,
    claims: visible,
    categoryStatuses,
    viewerStatus,
    openable,
    viewOnly: viewer.groups !== null && mine.length === 0,
    editableGroups:
      viewer.groups === null
        ? null
        : cats.filter((g) => claims[g]?.userId === viewer.userId),
    takenByAdminId: lead?.userId ?? null,
    takenByAdminName: lead?.fullName ?? null,
    takenAt: earliest(shown.map((c) => c.takenAt)),
    draftingStartedAt: earliest(shown.map((c) => c.draftingStartedAt)),
  };
}

/**
 * Barang yang boleh dilihat penampil. groups = null (SUPERADMIN/ADMIN) melihat
 * semua barang; Admin Specialist hanya barang dengan kategori dalam cakupannya.
 * Setiap item diberi `kategori` (group pemetaan) seperti pada detail.
 */
export async function scopeItems<T extends object>(
  db: Db,
  doc: T,
  groups: SpecialistCategory[] | null,
): Promise<T> {
  if (!("items" in doc) || !Array.isArray(doc.items)) return doc;
  const tagged = await withKategori(db, doc.items as Array<{ subKategori?: string }>);
  const items =
    groups === null
      ? tagged
      : tagged.filter((it) => (groups as string[]).includes(it.kategori));
  return { ...doc, items };
}

/**
 * Tulis ulang statusUsulan dari status per kategori. Penulisan bersyarat pada
 * updatedAt `doc`: bila penulis lain sudah menulis sesudahnya, hitungan penulis
 * itu yang berlaku.
 */
export async function syncRequestStatus(
  db: Db,
  doc: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const groups = await requestGroups(db, (doc.items ?? []) as Array<{ subKategori?: string }>);
  const claims = claimsOf(doc);
  const status = requestStatusFromClaims(groups, (g) => categoryStatus(claims, g));
  const held = status === "Hold" || status === "Cancel";
  const sync = {
    statusUsulan: status,
    statusUsulanResolvedAt: held
      ? ((doc.statusUsulanResolvedAt as Date | null | undefined) ?? new Date())
      : null,
  };
  await db
    .collection("eproc_requests")
    .updateOne({ requestId: doc.requestId, updatedAt: doc.updatedAt }, { $set: sync });
  return { ...doc, ...sync };
}

/**
 * Klaim atau buka request. Admin Specialist mengklaim setiap kategori request
 * yang ada di cakupannya dan belum dipegang. `open` juga memulai timer kategori
 * miliknya (status Drafting) dan menghitung ulang statusUsulan request. `take`
 * tidak mengubah status. SUPERADMIN/ADMIN tidak mengklaim: `take` tidak mengubah
 * apa pun, `open` mengubah statusUsulan langsung.
 */
export async function claimRequest(
  db: Db,
  viewer: Viewer,
  rid: string,
  mode: "take" | "open",
): Promise<ClaimResult> {
  const col = db.collection("eproc_requests");
  const current = await col.findOne({ requestId: rid }, { projection: { _id: 0 } });
  if (!current) return fail(404, "Request tidak ditemukan");

  const status = normalizeStatus(current.statusUsulan);
  if ((CLOSED_STATUSES as readonly string[]).includes(status)) {
    return fail(409, `Request sudah ${status.toLowerCase()}, tidak bisa dibuka`);
  }

  const groups = viewer.groups;
  if (groups === null && mode === "take") return { ok: true, doc: current };

  const now = new Date();
  const set: Record<string, unknown> = { updatedAt: now };
  if (mode === "open" && groups === null) set.statusUsulan = "Drafting";
  const filter: Record<string, unknown> = { requestId: rid };
  let firstClaim: CategoryClaim | null = null;

  if (groups !== null) {
    const claims: Claims = current.claims ?? {};
    // Klaim otomatis hanya untuk kategori sendiri; kategori backup diambil lewat takeOverCategory.
    const mine = (await requestGroups(db, current.items ?? [])).filter(
      (g) => groups.includes(g) || claims[g]?.userId === viewer.userId,
    );
    if (mine.length === 0) return fail(403, "Request ini tidak memuat kategori Anda");

    const free = mine.filter((g) => !claims[g]);
    const own = mine.filter((g) => claims[g]?.userId === viewer.userId);
    if (free.length === 0 && own.length === 0) {
      return fail(409, "Kategori request ini sudah diambil admin lain");
    }

    for (const g of free) {
      // Filter $exists membuat dua admin yang mengklaim bersamaan tidak sama-sama menang.
      filter[`claims.${g}`] = { $exists: false };
      const claim: CategoryClaim = {
        userId: viewer.userId,
        fullName: viewer.fullName,
        takenAt: now,
        draftingStartedAt: mode === "open" ? now : null,
      };
      set[`claims.${g}`] = claim;
      firstClaim ??= claim;
    }
    if (mode === "open") {
      for (const g of own) {
        const c = claims[g];
        // Kategori yang sudah dibatalkan tidak dibuka lagi; Hold dilanjutkan.
        if (c?.status === "Cancel") continue;
        if (c?.status === "Hold") set[`claims.${g}.status`] = "Drafting";
        // Sekali saja per kategori: buka ulang melanjutkan hitungan yang sama.
        if (c?.draftingStartedAt) continue;
        filter[`claims.${g}.draftingStartedAt`] = null;
        set[`claims.${g}.draftingStartedAt`] = now;
      }
    }
  }

  const doc = await col.findOneAndUpdate(
    filter,
    { $set: set },
    { returnDocument: "after", projection: { _id: 0 } },
  );
  if (!doc) {
    return fail(409, "Kategori request ini sudah diambil admin lain, muat ulang halaman");
  }

  if (firstClaim && !current.takenByAdminId) {
    const summary = {
      takenByAdminId: firstClaim.userId,
      takenByAdminName: firstClaim.fullName,
      takenAt: firstClaim.takenAt,
      draftingStartedAt: firstClaim.draftingStartedAt,
    };
    await col.updateOne({ requestId: rid, takenByAdminId: null }, { $set: summary });
    Object.assign(doc, summary);
  }

  if (mode === "open" && groups !== null) {
    return { ok: true, doc: await syncRequestStatus(db, doc) };
  }
  return { ok: true, doc };
}

/** Lama request dibiarkan sebelum PIC backup boleh mengambilnya. */
export const BACKUP_WAIT_HOURS = 4;

export type BackupAction = {
  group: SpecialistCategory;
  /** take = mengambil sebagai backup; takeover = mengambil alih klaim orang lain. */
  type: "take" | "takeover";
  allowed: boolean;
  holder: string | null;
  /** Kapan tombol backup aktif (bila belum diizinkan). */
  availableAt: Date | null;
};

/** PIC utama grup dianggap tidak tersedia bila belum ditetapkan, hilang, atau nonaktif. */
async function primaryUnavailable(db: Db, group: SpecialistCategory) {
  const map = await db
    .collection("category_mappings")
    .findOne({ group, aktif: true, picUtamaId: { $ne: null } });
  const _id = map?.picUtamaId ? toObjectId(String(map.picUtamaId)) : null;
  if (!_id) return true;
  const user = await db.collection("users").findOne({ _id });
  return !user || user.isActive === false;
}

/**
 * Aksi backup yang tersedia untuk Admin Specialist pada satu request:
 * kategori yang dipegang orang lain bisa diambil alih kapan saja; kategori
 * backup yang belum diklaim bisa diambil setelah BACKUP_WAIT_HOURS jam kerja
 * sejak request masuk, atau bila PIC utamanya nonaktif.
 */
export async function backupActions(
  db: Db,
  viewer: Viewer,
  doc: object,
  now: Date = new Date(),
): Promise<BackupAction[]> {
  const { items, statusUsulan, tanggalSubmit } = doc as {
    items?: Array<{ subKategori?: string }>;
    statusUsulan?: string;
    tanggalSubmit?: string | Date;
  };
  if (viewer.groups === null) return [];
  const status = normalizeStatus(statusUsulan);
  if ((CLOSED_STATUSES as readonly string[]).includes(status)) return [];

  const claims = claimsOf(doc);
  const seen = viewer.viewGroups ?? viewer.groups;
  const actions: BackupAction[] = [];
  for (const group of await requestGroups(db, items ?? [])) {
    if (!seen.includes(group)) continue;
    const claim = claims[group];
    if (claim) {
      if (claim.userId === viewer.userId || claim.status === "Cancel") continue;
      actions.push({ group, type: "takeover", allowed: true, holder: claim.fullName, availableAt: null });
      continue;
    }
    // Kategori sendiri yang belum diklaim diambil lewat tombol Open biasa.
    if (viewer.groups.includes(group)) continue;
    const submitted = new Date(tanggalSubmit ?? now);
    const availableAt = addBusinessHours(submitted, BACKUP_WAIT_HOURS);
    const allowed = now >= availableAt || (await primaryUnavailable(db, group));
    actions.push({ group, type: "take", allowed, holder: null, availableAt: allowed ? null : availableAt });
  }
  return actions;
}

/** Jalankan satu aksi backup dan catat di eproc_history. */
export async function takeOverCategory(
  db: Db,
  viewer: Viewer,
  rid: string,
  group: string,
): Promise<ClaimResult> {
  const col = db.collection("eproc_requests");
  const current = await col.findOne({ requestId: rid }, { projection: { _id: 0 } });
  if (!current) return fail(404, "Request tidak ditemukan");

  const action = (await backupActions(db, viewer, current)).find((a) => a.group === group);
  if (!action) return fail(403, "Kategori ini tidak bisa Anda ambil");
  if (!action.allowed) {
    const at = action.availableAt?.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
    return fail(409, `PIC utama masih punya waktu. Bisa diambil mulai ${at} WIB`);
  }

  const old = claimsOf(current)[action.group];
  const now = new Date();
  const claim: CategoryClaim = {
    userId: viewer.userId,
    fullName: viewer.fullName,
    takenAt: now,
    draftingStartedAt: old?.draftingStartedAt ?? now,
    ...(old?.status ? { status: old.status } : {}),
  };
  const key = `claims.${action.group}`;
  const set: Record<string, unknown> = { updatedAt: now, [key]: claim };
  if (!current.takenByAdminId || current.takenByAdminId === old?.userId) {
    set.takenByAdminId = viewer.userId;
    set.takenByAdminName = viewer.fullName;
    set.takenAt = now;
    set.draftingStartedAt = claim.draftingStartedAt;
  }
  // Filter pada pemegang lama membuat dua pengambil bersamaan tidak sama-sama menang.
  const filter = old
    ? { requestId: rid, [`${key}.userId`]: old.userId }
    : { requestId: rid, [key]: { $exists: false } };
  const doc = await col.findOneAndUpdate(
    filter,
    { $set: set },
    { returnDocument: "after", projection: { _id: 0 } },
  );
  if (!doc) return fail(409, "Klaim baru saja berubah, muat ulang halaman");

  const label = action.group.replace(/_/g, " ");
  await db.collection("eproc_history").insertOne({
    requestId: rid,
    action: old
      ? `Mengambil alih ${label} dari ${old.fullName}`
      : `Mengambil ${label} sebagai PIC backup`,
    at: now,
    by: viewer.fullName,
  });
  return { ok: true, doc: await syncRequestStatus(db, doc) };
}
