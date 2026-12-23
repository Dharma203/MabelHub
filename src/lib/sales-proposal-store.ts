import { ledBy } from "@/lib/team-leader";
import { isLeaderRole } from "@/lib/roles";
import { ObjectId, type Db } from "mongodb";

import { notifyQms, teamLeaderIds } from "@/lib/qms-notifications";
import { clampPage, totalPagesOf } from "@/lib/contract-query";
import type { ApprovalEdit } from "@/lib/approval-edit";
import { canViewRequest, ownerFilter } from "@/lib/eproc-access";
import { QUOTATION_COMPANIES, formatLetterNumber } from "@/lib/quotation";
import { ensureQuotationIndexes, getOrIssueQuotation } from "@/lib/quotation-store";
import type { PhotoKeys } from "@/lib/eproc-photos";
import { parseSalesSegments } from "@/lib/sales-segment";
import { findProposalPhotoKey, resolveProposalPhotos, withCatalogPhotos } from "@/lib/sales-proposal-photos";
import {
  PROPOSAL_SEGMENTS,
  SALES_PROPOSAL_SOURCE,
  belowPartnerPrice,
  describeRevision,
  formatSalesRequestId,
  parseProposalListQuery,
  prefillFromRequest,
  proposalTotal,
  toCatalogInfo,
  toCatalogProduct,
  type CatalogInfo,
  type ProposalInput,
  type ProposalItem,
  type SalesProposal,
} from "@/lib/sales-proposal";
import { can, rolesFor } from "@/lib/permissions";

const REQUESTS = "eproc_requests";
const REQUEST_COUNTER = "sls_request";

type Session = { userId: string; role: string; username: string; fullName: string };

type UserLite = { userId: string; fullName: string; username: string; role: string; salesCode: string; roleSegmen: string[] };

type RequestDoc = {
  requestId: string;
  source?: string;
  requestor?: string;
  pemohon?: string;
  lokasi?: string;
  statusRing?: string;
  segmen?: string;
  catatan?: string;
  items?: Parameters<typeof prefillFromRequest>[0][number][];
  createdBy?: { userId?: string };
  assignedTo?: { userId?: string };
  usulanSales?: SalesProposal;
};

export type SalesOption = { userId: string; fullName: string; salesCode: string; role: string; roleSegmen: string[] };

type Failure = { ok: false; status: number; error: string };
const fail = (status: number, error: string): Failure => ({ ok: false, status, error });

function toUserLite(user: Record<string, unknown>): UserLite {
  return {
    userId: String(user._id),
    fullName: String(user.fullName || user.username || ""),
    username: String(user.username ?? ""),
    role: String(user.role ?? ""),
    salesCode: String(user.salesCode ?? ""),
    roleSegmen: parseSalesSegments(user.roleSegmen),
  };
}

const USER_PROJECTION = { _id: 1, fullName: 1, username: 1, role: 1, salesCode: 1, roleSegmen: 1 } as const;

async function findUser(db: Db, userId: string): Promise<UserLite | null> {
  if (!ObjectId.isValid(userId)) return null;
  const user = await db
    .collection("users")
    .findOne({ _id: new ObjectId(userId) }, { projection: USER_PROJECTION });
  return user ? toUserLite(user) : null;
}

/** Sales yang boleh dipilih: Admin semua Sales/Leader, Leader timnya, Sales dirinya. */
export async function listSalesOptions(db: Db, session: Session): Promise<SalesOption[]> {
  let filter: Record<string, unknown>;
  if (can("proposal.anySales", session.role)) {
    filter = { $or: [{ role: { $in: ["SALES", "LEADER_SALES", "LEADER_SPECIALIST"] } }, { _id: new ObjectId(session.userId) }] };
  } else {
    const team =
      isLeaderRole(session.role) ? await db.collection("teams").findOne(ledBy(session.userId)) : null;
    const ids = [session.userId, ...((team?.memberIds as string[] | undefined) ?? [])];
    filter = { _id: { $in: ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id)) } };
  }
  const users = await db.collection("users").find(filter, { projection: USER_PROJECTION }).limit(500).toArray();
  return users
    .map(toUserLite)
    .map(({ userId, fullName, salesCode, role, roleSegmen }) => ({ userId, fullName, salesCode, role, roleSegmen }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "id"));
}

/** Sales hanya boleh menyentuh usulan atas namanya sendiri; selebihnya mengikuti akses request. */
async function canAccessProposal(db: Db, session: Session, doc: RequestDoc) {
  if (session.role === "SALES" && doc.usulanSales) return doc.usulanSales.sales.userId === session.userId;
  return canViewRequest(db, session, doc);
}

export async function listProposalRequests(db: Db, session: Session) {
  const owned = await ownerFilter(db, session);
  // ponytail: 300 terbaru cukup untuk dicari di dropdown; tambah pencarian server bila terlampaui.
  const found = await db
    .collection<RequestDoc>(REQUESTS)
    .find(owned ?? {}, { projection: { _id: 0, requestId: 1, pemohon: 1, usulanSales: 1 } })
    .sort({ createdAt: -1 })
    .limit(300)
    .toArray();
  const docs = found.filter(
    (d) => session.role !== "SALES" || !d.usulanSales || d.usulanSales.sales.userId === session.userId,
  );

  const manual = new Map<string, ProposalItem>();
  for (const doc of docs) {
    for (const item of doc.usulanSales?.items ?? []) {
      const key = item.nama.toLowerCase();
      if (item.isManual && !manual.has(key)) manual.set(key, { ...item, lampiran: [] });
    }
  }

  return {
    requests: docs.map((doc) => ({
      requestId: doc.requestId,
      pemohon: doc.pemohon ?? "",
      noSurat: doc.usulanSales?.noSurat ?? "",
    })),
    manualProducts: Array.from(manual.values()),
  };
}

/** Daftar usulan untuk halaman /usulan-sales, dibatasi sesuai akses pemirsa. */
export async function listProposals(db: Db, session: Session, params: URLSearchParams) {
  const { filter, sort, totalDir, page, pageSize } = parseProposalListQuery(params);
  const owned =
    session.role === "SALES" ? { "usulanSales.sales.userId": session.userId } : await ownerFilter(db, session);
  const scoped = owned ? { $and: [filter, owned] } : filter;
  const visible = { $and: [{ usulanSales: { $exists: true } }, owned ?? {}] };
  const col = db.collection<RequestDoc>(REQUESTS);
  const total = await col.countDocuments(scoped);
  const safePage = clampPage(page, total, pageSize);
  const skip = (safePage - 1) * pageSize;
  const projection = { _id: 0, requestId: 1, source: 1, usulanSales: 1 };

  let docs: RequestDoc[];
  if (totalDir) {
    // ponytail: total dihitung di aplikasi; simpan sebagai field bila usulan sudah ribuan.
    const all = await col.find(scoped, { projection }).sort({ requestId: 1 }).toArray();
    const amount = (d: RequestDoc) => proposalTotal(d.usulanSales!.items);
    docs = all.sort((a, b) => totalDir * (amount(a) - amount(b))).slice(skip, skip + pageSize);
  } else {
    docs = await col.find(scoped, { projection }).sort(sort).skip(skip).limit(pageSize).toArray();
  }

  // Opsi filter diambil dari semua usulan yang boleh dilihat, bukan hasil filter aktif.
  const facet = async (field: string) =>
    ((await col.distinct(field, visible)) as unknown[])
      .filter((v): v is string => typeof v === "string" && v !== "")
      .sort((a, b) => a.localeCompare(b, "id"));
  const [pemohon, sales] = await Promise.all([facet("usulanSales.pemohon"), facet("usulanSales.sales.fullName")]);

  return {
    data: docs.map((d) => ({ requestId: d.requestId, source: d.source ?? "", proposal: d.usulanSales! })),
    pagination: { page: safePage, pageSize, total, totalPages: totalPagesOf(total, pageSize) },
    options: { pemohon, sales },
  };
}

/** Usulan tanpa request dihapus beserta dokumennya; pada request biasa hanya usulannya. */
export async function deleteProposal(db: Db, session: Session, requestId: string): Promise<Failure | { ok: true }> {
  const col = db.collection<RequestDoc>(REQUESTS);
  const doc = await col.findOne({ requestId });
  if (!doc?.usulanSales) return fail(404, "Usulan tidak ditemukan");
  if (!(await canAccessProposal(db, session, doc))) return fail(403, "Request ini di luar akses Anda");

  const now = new Date();
  if (doc.source === SALES_PROPOSAL_SOURCE) {
    await col.deleteOne({ requestId });
  } else {
    await col.updateOne({ requestId }, { $unset: { usulanSales: "" }, $set: { updatedAt: now } });
  }
  await db.collection("eproc_history").insertOne({
    requestId,
    action: `Menghapus usulan sales ${doc.usulanSales.noSurat}`,
    at: now,
    by: session.fullName,
  });
  return { ok: true };
}

async function findCatalogPrices(db: Db, items: readonly ProposalItem[]) {
  const ids = items.flatMap((it) => (it.produkId && ObjectId.isValid(it.produkId) ? [new ObjectId(it.produkId)] : []));
  const prices = new Map<string, CatalogInfo>();
  if (ids.length === 0) return prices;
  const products = await db
    .collection("katalog_produk")
    .find({ _id: { $in: ids } }, { projection: { _id: 1, hargaProduk: 1, hargaPartner: 1, linkMabel: 1, linkArdit: 1 } })
    .toArray();
  for (const p of products) {
    prices.set(String(p._id), toCatalogInfo(p));
  }
  return prices;
}

/** Foto utama produk katalog (yang di storage) per produkId. */
async function findCatalogPhotos(db: Db, items: readonly ProposalItem[]) {
  const ids = items.flatMap((it) => (it.produkId && ObjectId.isValid(it.produkId) ? [new ObjectId(it.produkId)] : []));
  const photos = new Map<string, PhotoKeys>();
  if (ids.length === 0) return photos;
  const products = await db
    .collection("katalog_produk")
    .find({ _id: { $in: ids } }, { projection: { _id: 1, fotoKeys: 1 } })
    .toArray();
  for (const p of products) {
    const first = (p.fotoKeys as PhotoKeys[] | undefined)?.[0];
    if (first) photos.set(String(p._id), { fotoKey: first.fotoKey, thumbKey: first.thumbKey });
  }
  return photos;
}

export async function getProposalDetail(db: Db, session: Session, requestId: string) {
  const doc = await db.collection<RequestDoc>(REQUESTS).findOne({ requestId });
  if (!doc) return fail(404, "Request tidak ditemukan");
  if (!(await canAccessProposal(db, session, doc))) return fail(403, "Request ini di luar akses Anda");

  const proposal = doc.usulanSales ?? null;
  return {
    ok: true as const,
    data: {
      request: {
        requestId: doc.requestId,
        pemohon: doc.pemohon ?? "",
        lokasi: doc.lokasi ?? "",
        catatan: doc.catatan ?? "",
        segmen: PROPOSAL_SEGMENTS.find((s) => (s.ring && s.ring === doc.statusRing) || s.key === doc.segmen)?.key ?? "",
        salesUserId: doc.assignedTo?.userId ?? doc.createdBy?.userId ?? "",
      },
      proposal,
      prefill: proposal ? [] : prefillFromRequest(doc.items ?? []),
      prices: Object.fromEntries(await findCatalogPrices(db, proposal?.items ?? [])),
    },
  };
}

/**
 * Key object gambar untuk disajikan. Gambar produk tidak sensitif dan juga dipakai di katalog,
 * jadi cukup login; key harus milik usulan tersebut.
 */
export async function getProposalPhotoObjectKey(
  db: Db,
  requestId: string,
  fotoKey: string,
  size: "full" | "thumb",
): Promise<string | null> {
  const doc = await db
    .collection<RequestDoc>(REQUESTS)
    .findOne({ requestId }, { projection: { _id: 0, "usulanSales.items.lampiran": 1, "usulanSales.items.foto": 1 } });
  return findProposalPhotoKey(doc?.usulanSales?.items ?? [], fotoKey, size);
}

async function nextSalesRequestId(db: Db, sales: UserLite, input: ProposalInput) {
  const counter = await db
    .collection<{ _id: string; seq: number }>("counters")
    .findOneAndUpdate({ _id: REQUEST_COUNTER }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
  if (!counter) throw new Error("Counter nomor request tidak tersedia");

  const team = await db
    .collection("teams")
    .findOne({ $or: [{ leaderId: sales.userId }, { memberIds: sales.userId }] });
  const leader = team ? await findUser(db, String(team.leaderId)) : null;
  return formatSalesRequestId({ ...input, seq: counter.seq, sales, leader });
}

/** Produk manual ikut didaftarkan ke katalog; nama yang sudah ada (tanpa beda huruf besar) dilewati. */
async function addManualProductsToCatalog(db: Db, proposal: SalesProposal) {
  const catalog = db.collection("katalog_produk");
  for (const item of proposal.items.filter((it) => it.isManual)) {
    const name = item.nama.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const exists = await catalog.findOne({ namaProduk: { $regex: `^${name}$`, $options: "i" } });
    if (!exists) {
      await catalog.insertOne(toCatalogProduct(item, proposal.perusahaan, proposal.createdBy, proposal.updatedAt));
    }
  }
}

async function notifyProposal(db: Db, session: Session, requestId: string, proposal: SalesProposal) {
  const admins = await db
    .collection("users")
    .find({ role: { $in: [...rolesFor("notify.proposalAdmins")] } }, { projection: { _id: 1 } })
    .toArray();
  const leaders = await teamLeaderIds(db, [proposal.sales.userId]);
  const recipients = new Set([...admins.map((a) => String(a._id)), ...leaders, proposal.sales.userId]);
  recipients.delete(session.userId);
  if (recipients.size === 0) return;

  const id = encodeURIComponent(requestId);
  const title = `${proposal.revisi > 0 ? "Revisi" : "Baru"}: SPH Mandiri ${proposal.pemohon}`;
  const message = `${proposal.sales.fullName} · ${requestId} · No. Surat ${proposal.noSurat}`;
  await notifyQms(db, [proposal.sales.userId].filter((u) => recipients.has(u)), { title, message, link: `/qms/sales/usulan/${id}`, requestId, kind: "proposal" });
  await notifyQms(db, [...recipients].filter((u) => u !== proposal.sales.userId), { title, message, link: `/qms/leader/approval-usulan/${id}`, requestId, kind: "proposal" });
}

/** requestId null = usulan tanpa request: dibuatkan dokumen baru berakhiran -SLS. */
export async function saveProposal(
  db: Db,
  session: Session,
  input: ProposalInput,
  requestId: string | null,
): Promise<Failure | { ok: true; requestId: string; proposal: SalesProposal }> {
  const col = db.collection<RequestDoc>(REQUESTS);
  const existing = requestId ? await col.findOne({ requestId }) : null;
  if (requestId) {
    if (!existing) return fail(404, "Request tidak ditemukan");
    if (!(await canAccessProposal(db, session, existing))) return fail(403, "Request ini di luar akses Anda");
  }
  const previous = existing?.usulanSales;

  const currentSales = previous?.sales.userId ?? existing?.assignedTo?.userId ?? existing?.createdBy?.userId;
  const salesUserId = input.salesUserId || currentSales || session.userId;
  if (salesUserId !== currentSales && salesUserId !== session.userId) {
    const options = await listSalesOptions(db, session);
    if (!options.some((o) => o.userId === salesUserId)) return fail(403, "Sales tersebut di luar akses Anda");
  }
  const sales = await findUser(db, salesUserId);
  if (!sales) return fail(400, "Sales tidak ditemukan");

  const prices = await findCatalogPrices(db, input.items);
  const priceError = belowPartnerPrice(
    input.items,
    new Map(Array.from(prices, ([id, p]) => [id, p.partner])),
  );
  if (priceError) return fail(400, priceError);

  const rid = requestId ?? (await nextSalesRequestId(db, sales, input));
  const withFoto = withCatalogPhotos(input.items, await findCatalogPhotos(db, input.items));
  const photos = resolveProposalPhotos(withFoto, rid, session.userId, previous?.items ?? []);
  if (!photos.ok) return fail(400, photos.error);
  const items = photos.items;

  const company = QUOTATION_COMPANIES.find((c) => c.key === input.perusahaan)!;
  const { salesUserId: _picked, noSuratManual, ...fields } = input;
  let noSurat = noSuratManual || (previous?.perusahaan === company.key ? previous.noSurat : "");
  if (!noSurat) {
    await ensureQuotationIndexes(db);
    // Kunci "sales:" memisahkan nomor ini dari surat penawaran buatan Admin pada request yang sama.
    const issued = await getOrIssueQuotation(db, rid, `sales:${company.key}`, session.userId, (seq, date) =>
      formatLetterNumber(seq, company.code, date),
    );
    noSurat = issued.number;
  }

  const now = new Date();
  const actor = { userId: session.userId, fullName: session.fullName };
  const proposal: SalesProposal = {
    ...fields,
    items,
    noSurat,
    sales: { userId: sales.userId, fullName: sales.fullName, role: sales.role },
    revisi: previous ? previous.revisi + 1 : 0,
    createdBy: previous?.createdBy ?? actor,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };

  if (existing) {
    await col.updateOne({ requestId: rid }, { $set: { usulanSales: proposal, updatedAt: now } });
  } else {
    const owner = { userId: sales.userId, role: sales.role, username: sales.username, fullName: sales.fullName };
    await db.collection(REQUESTS).insertOne({
      requestId: rid,
      source: SALES_PROPOSAL_SOURCE,
      requestor: sales.fullName,
      pemohon: input.pemohon,
      lokasi: input.lokasi,
      klpd: "",
      statusRing: PROPOSAL_SEGMENTS.find((s) => s.key === input.segmen)?.ring ?? "",
      segmen: input.segmen,
      deadlineUsulan: "",
      tanggalSubmit: now.toISOString(),
      catatan: "",
      items: [],
      statusUsulan: null,
      takenByAdminId: null,
      takenByAdminName: null,
      takenAt: null,
      createdBy: { ...actor, role: session.role, username: session.username },
      assignedTo: owner,
      usulanSales: proposal,
      createdAt: now,
      updatedAt: now,
    });
  }

  const changes = previous ? describeRevision(previous, proposal) : [];
  await db.collection("eproc_history").insertOne({
    requestId: rid,
    action: previous
      ? `Revisi usulan sales ${noSurat}${changes.length ? `: ${changes.join("; ")}` : ""}`
      : `Membuat usulan sales ${noSurat}`,
    at: now,
    by: session.fullName,
  });

  try {
    await addManualProductsToCatalog(db, proposal);
  } catch (e) {
    // Usulan sudah tersimpan; gagal menambah katalog tidak boleh membatalkannya.
    console.error("Gagal menambah produk manual ke katalog", e);
  }

  try {
    await notifyProposal(db, session, rid, proposal);
  } catch (e) {
    // Usulan sudah tersimpan; gagal notifikasi tidak boleh membatalkannya.
    console.error("Gagal mengirim notifikasi usulan sales", e);
  }

  return { ok: true, requestId: rid, proposal };
}

/** Koreksi harga penawaran dari halaman approval; dicatat sebagai revisi usulan. */
export async function updateOfferPrices(
  db: Db,
  session: Session,
  requestId: string,
  edit: Pick<Extract<ApprovalEdit, { kind: "offers" }>, "offers" | "settings" | "statuses">,
): Promise<Failure | { ok: true; proposal: SalesProposal }> {
  const { offers, settings, statuses } = edit;
  const col = db.collection<RequestDoc>(REQUESTS);
  const previous = (await col.findOne({ requestId }))?.usulanSales;
  if (!previous) return fail(404, "Usulan sales tidak ditemukan");

  const prices = new Map(offers.map((o) => [o.id, o.harga]));
  if (offers.some((o) => !previous.items.some((it) => it.id === o.id))) return fail(404, "Barang tidak ditemukan");
  const stock = new Map(statuses.map((st) => [st.id, st]));
  if (statuses.some((st) => !previous.items.some((it) => it.id === st.id))) return fail(404, "Barang tidak ditemukan");
  const items = previous.items.map((it) => ({
    ...it,
    harga: prices.get(it.id) ?? it.harga,
    ...(stock.has(it.id) ? { statusStok: stock.get(it.id)!.statusStok, indentHari: stock.get(it.id)!.indentHari } : {}),
  }));

  const next = { ...previous, ...settings, items };
  if (describeRevision(previous, next).length === 0) return { ok: true, proposal: previous };
  const changed = items.filter((it, i) => it.harga !== previous.items[i].harga);
  const catalog = await findCatalogPrices(db, changed);
  const priceError = belowPartnerPrice(changed, new Map(Array.from(catalog, ([id, p]) => [id, p.partner])));
  if (priceError) return fail(400, priceError);

  const now = new Date();
  const proposal: SalesProposal = { ...next, revisi: previous.revisi + 1, updatedAt: now };
  await col.updateOne({ requestId }, { $set: { usulanSales: proposal, updatedAt: now } });
  await db.collection("eproc_history").insertOne({
    requestId,
    action: `Revisi usulan sales ${proposal.noSurat}: ${describeRevision(previous, proposal).join("; ")}`,
    at: now,
    by: session.fullName,
  });
  try {
    await notifyProposal(db, session, requestId, proposal);
  } catch (e) {
    // Harga sudah tersimpan; gagal notifikasi tidak boleh membatalkannya.
    console.error("Gagal mengirim notifikasi usulan sales", e);
  }
  return { ok: true, proposal };
}
