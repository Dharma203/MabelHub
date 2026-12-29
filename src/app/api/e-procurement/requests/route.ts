import { ledBy } from "@/lib/team-leader";
import { isLeaderRole } from "@/lib/roles";
import { NextResponse, after } from "next/server";
import { eprocAdminIds, notifyQms, notifyRequestParties } from "@/lib/qms-notifications";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { ObjectId, type Filter } from "mongodb";
import { assertLoggedIn } from "@/lib/auth-server";
import { clampPage, totalPagesOf } from "@/lib/contract-query";
import {
  FACET_FIELDS,
  buildEProcListFilter,
  buildEProcSort,
  derivedSortStage,
  parseEProcListParams,
} from "@/lib/e-procurement-query";
import { visibilityFilter, visibleGroups } from "@/lib/e-procurement-backup";
import { specialistScope } from "@/lib/specialist-scope";
import { ownerFilter } from "@/lib/eproc-access";
import { validateBrandPhotos } from "@/lib/eproc-product-fields";
import { photoView, resolvePhotos } from "@/lib/eproc-photos";
import { scopeItems, withViewerClaims } from "@/lib/e-procurement-claims";
import { EXCLUDE_SALES_PROPOSAL } from "@/lib/sales-proposal";
import { projectsByRequest } from "@/lib/procurement-sph";
import { formatRequestId } from "@/lib/request-id";
import { notifyNewRequest } from "@/lib/eproc-email";
import { APPROVAL_ROLES } from "@/lib/approval-edit";
import { can } from "@/lib/permissions";
import { QUOTATION_COLLECTION } from "@/lib/quotation-store";

const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

type Segment = "RING 1" | "RING 2" | "RING 3" | "RING 4" | string;

type ProductItem = {
  id: string;
  merek: string;
  subKategori: string;
  qty: number;
  spesifikasi: string;
  paguPerItem: number | "";
  hargaTayang: number | "";
  linkInaproc: string;
  linkEcom: string;

  // Admin Response Fields per item
  statusBarangAdmin?: string;
  tayangInaprocAdmin?: string;
  catatanAdminItem?: string; // ✅ new per-item admin note
};

type AssignedTo = {
  userId: string;
  role: string;
  username: string;
  fullName: string;
};

type EProcDoc = {
  requestId: string;
  requestor: string;
  pemohon: string;
  klpd?: string;
  statusRing?: string;
  bendera?: string;
  lokasi: string;
  segmen: Segment;
  deadlineUsulan: string;
  tanggalSubmit: string;
  catatan?: string;

  brandPhotos?: Record<string, string>;
  brandPhotoKeys?: Record<string, { fotoKey: string; thumbKey: string }>;
  items: ProductItem[];

  createdBy: {
    userId: string;
    role: string;
    username: string;
    fullName: string;
  };

  // ✅ new
  assignedTo: AssignedTo;

  createdAt: Date;
  updatedAt: Date;

  takenByAdminId: string | null;
  takenByAdminName: string | null;
  takenAt: Date | null;
  statusUsulan: string | null;

  perusahaan?: string;
  catatanAdmin?: string; // TBD: will be obsoleted, kept for old data compat
  statusAkhir?: string;

  // ✅ New Finance / Contract tracking
  tanggalKontrak?: string;
  nominalKontrak?: number;

  tanggalPembayaran?: string;
  nominalPembayaran?: number;
};

type TeamDoc = { leaderId: string; memberIds: string[] };

async function getLeaderAllowedUserIds(db: any, leaderId: string) {
  const team = (await db
    .collection("teams")
    .findOne(ledBy(leaderId))) as TeamDoc | null;
  const ids = [leaderId, ...(team?.memberIds ?? [])];
  return Array.from(new Set(ids));
}

async function getUserLite(
  db: any,
  userId: string,
): Promise<AssignedTo | null> {
  if (!ObjectId.isValid(userId)) return null;
  const u = await db
    .collection("users")
    .findOne(
      { _id: new ObjectId(userId) },
      { projection: { role: 1, username: 1, fullName: 1 } },
    );
  if (!u) return null;
  return {
    userId,
    role: String((u as any).role || ""),
    username: String((u as any).username || ""),
    fullName: String((u as any).fullName || ""),
  };
}

declare global {
   
  var __eproc_indexes_promise: Promise<void> | undefined;
}

async function ensureIndexes(db: any) {
  if (!global.__eproc_indexes_promise) {
    global.__eproc_indexes_promise = (async () => {
      const col = db.collection("eproc_requests");
      await col.createIndex({ requestId: 1 }, { unique: true });
      await col.createIndex({ takenByAdminId: 1, takenAt: -1 });
      await col.createIndex({ createdAt: -1 });
      await col.createIndex({ "createdBy.userId": 1, createdAt: -1 });

      // ✅ new indexes for assignment
      await col.createIndex({ "assignedTo.userId": 1, createdAt: -1 });
    })();
  }
  await global.__eproc_indexes_promise;
}

async function makeRequestId(db: any, assignedTo: AssignedTo, pemohon: string) {
  const counter = await db
    .collection("counters")
    .findOneAndUpdate({ _id: "eproc_request" }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
  const seq = counter?.seq;
  if (!seq) throw new Error("Counter nomor request tidak tersedia");
  const sales = ObjectId.isValid(assignedTo.userId)
    ? await db.collection("users").findOne({ _id: new ObjectId(assignedTo.userId) }, { projection: { salesCode: 1 } })
    : null;
  return formatRequestId({
    seq,
    sales: { fullName: assignedTo.fullName, salesCode: sales?.salesCode },
    date: new Date(),
    pemohon,
  });
}

/** Nilai distinct mentah -> opsi filter: hanya string berisi, unik, terurut. */
function facetOptions(values: unknown[]): string[] {
  const out = new Set<string>();
  for (const value of values) {
    if (typeof value === "string" && value.trim()) out.add(value.trim());
  }
  return Array.from(out).sort((a, b) => a.localeCompare(b, "id"));
}

/** Daftar tidak membawa data foto (Base64 lama bisa ratusan KB per request). */
const LIST_PROJECTION = { _id: 0, brandPhotos: 0, brandPhotoKeys: 0, adminPhotoKeys: 0 } as const;

export async function GET(req: Request) {
  const auth = assertLoggedIn(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(req.url);

  // ✅ Ambil parameter dengan validation
  const statusUsulan = (searchParams.get("statusUsulan") ?? "").toLowerCase();
  const statusAkhir = (searchParams.get("statusAkhir") ?? "").toLowerCase();

  const validStatusUsulan = ["masuk", "proses", "done", "hold", "cancel"];
  const validStatusAkhir = ["barang terkirim ke user", "terbit bast"];

  const client = await clientPromise;
  const db = client.db(getDbName());
  await ensureIndexes(db);

  const col = db.collection<EProcDoc>("eproc_requests");
  // Sales hanya melihat miliknya, Leader hanya timnya; null = role tidak dibatasi per pemilik.
  const owned = await ownerFilter(db, auth.session);
  // Dokumen usulan sales hanya ikut bila diminta halaman approval Leader Specialist dan dashboard Leader/Admin Sales; antrean Admin tidak memuatnya.
  const proposalScope =
    searchParams.get("includeProposals") === "1" &&
    (APPROVAL_ROLES.includes(auth.session.role) || ["LEADER_SALES", "ADMIN_SALES"].includes(auth.session.role))
      ? {}
      : EXCLUDE_SALES_PROPOSAL;
  const filter: any = { ...proposalScope };
  if (validStatusUsulan.includes(statusUsulan)) {
    filter.statusUsulan = { $regex: `^${statusUsulan}$`, $options: "i" }; // case-insensitive
  }

  if (validStatusAkhir.includes(statusAkhir)) {
    filter.statusAkhir = { $regex: `^${statusAkhir}$`, $options: "i" }; // case-insensitive
  }

  // Mode tabel standar (halaman /e-procurement-response): pencarian, filter
  // multi-pilih, rentang tanggal, sort, dan paginasi dihitung di database.
  // Tanpa `paginated=1` perilaku lama dipertahankan agar pemanggil lain tidak berubah.
  if (searchParams.get("paginated") === "1") {
    const params = parseEProcListParams(searchParams);
    const scope = await specialistScope(db, auth.session.userId);
    const viewer = {
      userId: auth.session.userId,
      fullName: auth.session.fullName,
      groups: scope.groups,
    };
    const now = new Date();
    const inScope = visibilityFilter(scope, now);
    const built = buildEProcListFilter(params, now.getTime()) as Filter<EProcDoc>;
    const extra = [filter, inScope, owned ?? {}].filter((f) => Object.keys(f).length > 0);
    const paged: Filter<EProcDoc> =
      extra.length > 0 ? { $and: [built, ...extra] } : built;
    const { spec, derivedField } = buildEProcSort(params.sort);

    const total = await col.countDocuments(paged);
    const safePage = clampPage(params.page, total, params.pageSize);
    const skip = (safePage - 1) * params.pageSize;

    // Sort kolom turunan (jumlah barang / total qty) butuh aggregation karena
    // nilainya tidak tersimpan di dokumen.
    const items = derivedField
      ? await col
          .aggregate([
            { $match: paged },
            derivedSortStage(derivedField),
            { $sort: spec },
            { $skip: skip },
            { $limit: params.pageSize },
            { $project: { _id: 0 } },
          ])
          .toArray()
      : await col
          .find(paged, { projection: LIST_PROJECTION })
          .sort(spec)
          .skip(skip)
          .limit(params.pageSize)
          .toArray();

    // Opsi filter diambil dari seluruh antrean (bukan hasil filter aktif) supaya
    // pengguna bisa menambah nilai lain tanpa menghapus pilihannya sendiri.
    const facetBase = {
      $and: [proposalScope, inScope, owned ?? {}],
    };
    const facets = await Promise.all(
      FACET_FIELDS.map((field) => col.distinct(field, facetBase)),
    );

    // Penanda SPH sudah digenerate (nomor surat terbit) untuk tombol unduh di daftar.
    const issuedIds = new Set<string>(
      await db.collection(QUOTATION_COLLECTION).distinct("requestId", { requestId: { $in: items.map((d) => String(d.requestId)) } }),
    );

    const projects = await projectsByRequest(db, items.map((d) => String(d.requestId)));

    return NextResponse.json(
      {
        data: await Promise.all(
          items.map(async (doc) => {
            const viewGroups = visibleGroups(scope, doc, now);
            const scoped = withViewerClaims(await scopeItems(db, doc, viewGroups), { ...viewer, viewGroups });
            return { ...scoped, sphGenerated: issuedIds.has(String(doc.requestId)), projects: projects.get(String(doc.requestId)) };
          }),
        ),
        pagination: {
          page: safePage,
          pageSize: params.pageSize,
          total,
          totalPages: totalPagesOf(total, params.pageSize),
        },
        serverNow: new Date().toISOString(),
        options: Object.fromEntries(
          FACET_FIELDS.map((field, i) => [field, facetOptions(facets[i])]),
        ),
      },
      { headers: NO_STORE },
    );
  }

  // if (mode === "takeable") {
  //   filter.takenByAdminId = null;
  // } else if (mode === "taken") {
  //   filter.takenByAdminId = { $ne: null };
  // } else if (mode === "mine") {
  //   // ✅ mine = createdBy OR assignedTo
  //   filter.$or = [
  //     { "createdBy.userId": auth.session.userId },
  //     { "assignedTo.userId": auth.session.userId },
  //   ];
  // } else if (mode === "all") {
  // //   // untuk halaman rekapitulasi & dashboard response
  // //   // SUPERADMIN & ADMIN: lihat semua e-proc
  //   if (auth.session.role !== "SUPERADMIN" && auth.session.role !== "ADMIN") {
  //     // Sales/Leader sees only their own or assigned
  //     filter.$or = [
  //       { "createdBy.userId": auth.session.userId },
  //       { "assignedTo.userId": auth.session.userId },
  //     ];
  //   }
  // } else {
  //   filter.takenByAdminId = null;
  // }

  // Admin Specialist hanya menerima request kategorinya (plus buatan/tugasnya sendiri).
  const { userId, role } = auth.session;
  const scope =
    role === "ADMIN_SPECIALIST" ? await specialistScope(db, userId) : null;
  const visible = scope
    ? {
        $and: [
          filter,
          {
            $or: [
              visibilityFilter(scope),
              { "createdBy.userId": userId },
              { "assignedTo.userId": userId },
            ],
          },
        ],
      }
    : owned
      ? { $and: [filter, owned] }
      : filter;

  const items = await col
    .find(visible, { projection: LIST_PROJECTION })
    .sort({ takenAt: -1, createdAt: -1 })
    .limit(500)
    .toArray();

  if (!scope) return NextResponse.json({ data: items });

  // Pada request campuran, barang kategori lain tidak ikut dikirim.
  const data = await Promise.all(
    items.map((doc) =>
      doc.createdBy?.userId === userId || doc.assignedTo?.userId === userId
        ? doc
        : scopeItems(db, doc, visibleGroups(scope, doc)),
    ),
  );
  return NextResponse.json({ data });
}

export async function POST(req: Request) {
  const auth = assertLoggedIn(req);
  if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status });

  const session = auth.session;

  // hanya role ini yang boleh create
  if (!can("request.create", session.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const header = body?.header ?? {};
  const items: ProductItem[] = Array.isArray(body?.items) ? body.items : [];

  const requestor = String(header.requestor ?? "").trim();
  const pemohon = String(header.pemohon ?? "").trim();
  const segmen = String(header.segmen ?? "").trim();
  const deadlineUsulan = String(header.deadline ?? "").trim();
  const lokasi = String(header.lokasi ?? "").trim();
  const catatan = String(header.catatanHeader ?? "").trim();
  const bendera = String(header.bendera ?? "").trim();
  const klpd = String(header.klpd ?? "").trim();
  const statusRing = String(header.statusRing ?? "").trim();

  // ✅ assignee input (opsional)
  const assignedToUserIdRaw =
    String(header.assignedToUserId ?? "").trim() ||
    String(body?.assignedToUserId ?? "").trim();

  if (!requestor || !pemohon || !segmen) {
    return NextResponse.json(
      { error: "Header wajib: requestor, pemohon, segmen" },
      { status: 400 },
    );
  }

  if (!deadlineUsulan) {
    return NextResponse.json(
      { error: "Deadline usulan wajib diisi" },
      { status: 400 },
    );
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dlDate = new Date(deadlineUsulan);
  dlDate.setHours(0, 0, 0, 0);

  if (isNaN(dlDate.getTime())) {
    return NextResponse.json(
      { error: "Format deadline tidak valid" },
      { status: 400 },
    );
  }

  const diffTime = dlDate.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  // Form Quotation (QMS) boleh memakai tanggal hari ini; form portal lama tetap minimal 3 hari.
  const minDays = header.portal === "qms" ? 0 : 3;
  if (diffDays < minDays) {
    return NextResponse.json(
      { error: minDays ? "Deadline usulan minimal 3 hari dari hari ini" : "Deadline usulan tidak boleh sebelum hari ini" },
      { status: 400 },
    );
  }

  const client = await clientPromise;
  const db = client.db(getDbName());
  await ensureIndexes(db);

  // =========================
  // Resolve target assignment
  // =========================
  let targetUserId = session.userId;

  if (assignedToUserIdRaw) {
    if (session.role === "SALES") {
      return NextResponse.json(
        { error: "FORBIDDEN: sales tidak boleh assign user lain" },
        { status: 403 },
      );
    }

    if (isLeaderRole(session.role)) {
      const allowed = await getLeaderAllowedUserIds(db, session.userId);
      if (!allowed.includes(assignedToUserIdRaw)) {
        return NextResponse.json(
          { error: "FORBIDDEN: target bukan anggota team leader" },
          { status: 403 },
        );
      }
    }

    if (can("request.assign.create", session.role)) {
      if (assignedToUserIdRaw !== session.userId) {
        const u = await getUserLite(db, assignedToUserIdRaw);
        if (!u)
          return NextResponse.json(
            { error: "Target user tidak ditemukan" },
            { status: 404 },
          );
        if (u.role !== "SALES" && !isLeaderRole(u.role)) {
          return NextResponse.json(
            {
              error: `FORBIDDEN: ${session.role} hanya boleh assign ke SALES/LEADER`,
            },
            { status: 403 },
          );
        }
      }
    }

    targetUserId = assignedToUserIdRaw;
  }

  const assignedTo = (await getUserLite(db, targetUserId)) || {
    userId: targetUserId,
    role: "",
    username: "",
    fullName: "",
  };

  const requestId = await makeRequestId(db, assignedTo, pemohon);
  const now = new Date();

  const photoValidation = validateBrandPhotos(body?.brandPhotos, items);
  if (!photoValidation.ok) {
    return NextResponse.json({ error: photoValidation.error }, { status: 400 });
  }
  const photos = await resolvePhotos({
    requestId,
    userId: session.userId,
    photos: photoValidation.photos,
    uploads: body?.brandPhotoUploads,
    items,
  });
  if (!photos.ok) {
    return NextResponse.json({ error: photos.error }, { status: 400 });
  }

  const doc: EProcDoc = {
    requestId,
    requestor,
    pemohon,
    klpd,
    statusRing,
    bendera,
    lokasi,
    statusUsulan: "masuk",
    segmen,
    deadlineUsulan: deadlineUsulan || "",
    tanggalSubmit: now.toISOString(),
    catatan: catatan || "",

    items,
    brandPhotos: photos.brandPhotos,
    brandPhotoKeys: photos.brandPhotoKeys,

    createdBy: {
      userId: session.userId,
      role: session.role,
      username: session.username,
      fullName: session.fullName,
    },

    assignedTo,

    createdAt: now,
    updatedAt: now,

    takenByAdminId: null,
    takenByAdminName: null,
    takenAt: null,
  };

  await db.collection<EProcDoc>("eproc_requests").insertOne(doc);
  await notifyQms(db, (await eprocAdminIds(db)).filter((id) => id !== session.userId), {
    title: "Task Baru Masuk",
    message: `${requestId} · ${pemohon} (${requestor})`,
    link: "/qms/inbox",
    requestId,
    kind: "request",
  });
  await notifyRequestParties(db, doc, session.userId, {
    title: "Request E-Procurement Baru",
    message: `${requestId} · ${pemohon} (${requestor})`,
    link: `/qms/sales/eproc/${encodeURIComponent(requestId)}`,
    requestId,
  });
  // Email dikirim setelah respons; kegagalannya tidak membatalkan request.
  after(() =>
    notifyNewRequest(db, doc).catch((e) => console.error("Gagal memproses email request baru", e)),
  );
  return NextResponse.json({ data: { ...doc, ...photoView(doc) } }, { status: 201 });
}
