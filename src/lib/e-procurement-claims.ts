import type { Db } from "mongodb";
import { withKategori } from "@/lib/category-mapping";
import { visibleGroups, type SpecialistScope } from "@/lib/e-procurement-backup";
import { CLOSED_STATUSES, isClosed, normalizeStatus } from "@/lib/e-procurement-status";
import { categoryLabel, type SpecialistCategory } from "@/lib/roles";

/**
 * Klaim per kategori (group) pada satu request: satu Admin Specialist per kategori,
 * dan timer drafting dihitung per kategori sejak request dibuka.
 * Field `takenBy*`, `takenAt`, `draftingStartedAt` di dokumen hanya ringkasan
 * klaim pertama untuk kompatibilitas pembaca lama.
 */
export type ClaimStatus = "Drafting" | "Hold" | "Cancel" | "Done";

export type CategoryClaim = {
  userId: string;
  fullName: string;
  takenAt: Date;
  draftingStartedAt: Date | null;
  /** Status kategori ini; kosong berarti Drafting bila sudah dibuka (ada timer). */
  status?: ClaimStatus;
  /** Kapan `status` terakhir berubah; klaim lama belum punya. */
  statusAt?: Date;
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
  return states.includes("Done") ? "Done" : "Cancel";
}

/**
 * Status kategori yang mengikuti status barangnya: Done bila semua barang (selain Cancel) Done,
 * Cancel bila semua Cancel, dan kembali Drafting bila kategori yang tadinya tertutup dibuka lagi.
 * undefined = status kategori tidak berubah.
 */
export function categoryStatusFromItems(
  items: ReadonlyArray<{ statusBarangAdmin?: string }>,
  current: CategoryStatus,
): ClaimStatus | undefined {
  const states = items.map((i) => (i.statusBarangAdmin ?? "").toLowerCase());
  const live = states.filter((s) => s !== "cancel");
  if (states.length > 0 && live.length === 0) return "Cancel";
  if (live.length > 0 && live.every((s) => s === "done")) return "Done";
  return current === "Done" || current === "Cancel" ? "Drafting" : undefined;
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
 * `viewOnly` = specialist belum memegang kategori apa pun di request ini; `editableGroups` =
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
  const categoryStatuses = Object.fromEntries(
    cats.map((g) => [g, categoryStatus(claims, g)]),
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
        if (c?.status === "Hold") {
          set[`claims.${g}.status`] = "Drafting";
          set[`claims.${g}.statusAt`] = now;
        }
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

export type BackupAction = {
  group: SpecialistCategory;
  /** take = mengambil sebagai backup; takeover = mengambil alih klaim admin nonaktif. */
  type: "take" | "takeover";
  holder: string | null;
};

/**
 * Aksi backup yang tersedia untuk Admin Specialist pada satu request: kategori
 * backup yang belum diklaim dan sudah boleh dilihat, serta kategori yang
 * pemegang klaimnya tidak aktif lagi.
 */
export async function backupActions(
  db: Db,
  scope: SpecialistScope,
  doc: object,
  now: Date = new Date(),
): Promise<BackupAction[]> {
  const { items, statusUsulan } = doc as {
    items?: Array<{ subKategori?: string }>;
    statusUsulan?: string;
  };
  const seen = visibleGroups(scope, doc, now);
  if (scope.groups === null || seen === null || isClosed(statusUsulan)) return [];

  const claims = claimsOf(doc);
  const actions: BackupAction[] = [];
  for (const group of await requestGroups(db, items ?? [])) {
    if (!seen.includes(group)) continue;
    const claim = claims[group];
    if (claim) {
      if (claim.status === "Cancel" || scope.activeSpecialistIds.includes(claim.userId)) continue;
      if (claim.userId === scope.userId) continue;
      actions.push({ group, type: "takeover", holder: claim.fullName });
    } else if (!scope.groups.includes(group)) {
      // Kategori sendiri yang belum diklaim diambil lewat tombol Open biasa.
      actions.push({ group, type: "take", holder: null });
    }
  }
  return actions;
}

/** Jalankan satu aksi backup dan catat di eproc_history. */
export async function takeOverCategory(
  db: Db,
  scope: SpecialistScope,
  fullName: string,
  rid: string,
  group: string,
): Promise<ClaimResult> {
  const col = db.collection("eproc_requests");
  const current = await col.findOne({ requestId: rid }, { projection: { _id: 0 } });
  if (!current) return fail(404, "Request tidak ditemukan");

  const action = (await backupActions(db, scope, current)).find((a) => a.group === group);
  if (!action) return fail(403, "Kategori ini tidak bisa Anda ambil");

  const old = claimsOf(current)[action.group];
  const now = new Date();
  const claim: CategoryClaim = {
    userId: scope.userId,
    fullName: fullName,
    takenAt: now,
    draftingStartedAt: old?.draftingStartedAt ?? now,
    ...(old?.status ? { status: old.status } : {}),
    ...(old?.statusAt ? { statusAt: old.statusAt } : {}),
  };
  const key = `claims.${action.group}`;
  const set: Record<string, unknown> = { updatedAt: now, [key]: claim };
  if (!current.takenByAdminId || current.takenByAdminId === old?.userId) {
    set.takenByAdminId = scope.userId;
    set.takenByAdminName = fullName;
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

  const label = categoryLabel(action.group);
  await db.collection("eproc_history").insertOne({
    requestId: rid,
    action: old
      ? `Mengambil alih ${label} dari ${old.fullName}`
      : `Mengambil ${label} sebagai PIC backup`,
    at: now,
    by: fullName,
  });
  return { ok: true, doc: await syncRequestStatus(db, doc) };
}
