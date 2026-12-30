import { ledBy } from "@/lib/team-leader";
import { isLeaderRole } from "@/lib/roles";
import { can } from "@/lib/permissions";
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { eprocAdminIds, notifyQms, notifyRequestParties } from "@/lib/qms-notifications";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn } from "@/lib/auth-server";
import {
  isValidStatusRing,
  isSwastaKlpd,
  validateBrandPhotos,
  validateProductFields,
} from "@/lib/eproc-product-fields";
import { categoryKeys } from "@/lib/categories";
import {
  deletePhotos,
  photoView,
  resolvePhotos,
  type PhotoKeys,
} from "@/lib/eproc-photos";
import type { ProposalItem } from "@/lib/sales-proposal";
import { unusedByProposal } from "@/lib/sales-proposal-photos";

export const runtime = "nodejs";
type ProductItem = {
  id: string;
  merek: string;
  kategori?: string;
  subKategori: string;
  klpd?: string;
  qty: number;
  spesifikasi: string;
  paguPerItem: number | "";
  hargaTayang: number | "";
  linkInaproc: string;
  linkEcom: string;

  // Admin Response Fields per item
  statusBarangAdmin?: string; // e.g Todo, Progress, Hold, Cancel, Done
  tayangInaprocAdmin?: string; // e.g Ya, Tidak
};

type EProcDoc = {
  usulanSales?: { items?: ProposalItem[] };
  requestId: string;
  requestor: string;
  pemohon: string;
  klpd?: string;
  statusRing?: string;
  bendera?: string;
  lokasi: string;
  statusUsulan: string;
  segmen: string;
  deadlineUsulan: string;
  tanggalSubmit: string;
  catatan?: string;

  items: ProductItem[];
  brandPhotos?: Record<string, string>;
  brandPhotoKeys?: Record<string, PhotoKeys>;

  createdBy: {
    userId: string;
    role: string;
    username: string;
    fullName: string;
  };

  assignedTo?: {
    userId: string;
    role: string;
    username: string;
    fullName: string;
  };

  createdAt: Date;
  updatedAt: Date;

  takenByAdminId: string | null;
  takenByAdminName: string | null;
  takenAt: Date | null;

  // Admin Response Fields
  perusahaan?: string;
  catatanAdmin?: string;
  statusAkhir?: string; // Computed automatically
  // History tracking
  history?: {
    action: string;
    actor: string;
    timestamp: Date;
    details: string[];
  }[];
};

async function getParams<T>(ctx: { params: T | Promise<T> }) {
  return await Promise.resolve(ctx.params);
}

function canAccess(session: any, doc: EProcDoc) {
  if (can("request.reviseAny", session.role)) return true;
  if (doc.createdBy?.userId === session.userId) return true;
  if (doc.assignedTo?.userId === session.userId) return true;
  return false;
}

async function getLeaderAllowedUserIds(db: any, leaderId: string) {
  const team = await db.collection("teams").findOne(ledBy(leaderId));
  const ids = [leaderId, ...(team?.memberIds ?? [])];
  return Array.from(new Set(ids));
}

async function getUserLite(db: any, userId: string) {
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
    role: String(u.role || ""),
    username: String(u.username || ""),
    fullName: String(u.fullName || ""),
  };
}

export async function GET(
  req: Request,
  { params } : { params: Promise<{ requestId : string}>}
) {
  const auth = assertLoggedIn(req);
  if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { requestId } = await params;
  const rid = decodeURIComponent(requestId);

  const client = await clientPromise;
  const db = client.db(getDbName());
  const col = db.collection<EProcDoc>("eproc_requests");

  const doc = await col.findOne({ requestId: rid }, { projection: { _id: 0 } });
  if (!doc) {
    return NextResponse.json({ error: "Request tidak ditemukan" }, { status: 404 });
  }

  if (!canAccess(auth.session, doc)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  // ✅ Satu-satunya kondisi yang mengunci revisi
  const statusAkhirNow = (doc.statusAkhir || "").trim().toLowerCase();
  if (statusAkhirNow === "rilis kontrak") {
    return NextResponse.json(
      { error: "Request sudah rilis kontrak, tidak bisa direvisi" },
      { status: 409 },
    );
  }

  const klpd =
    doc.klpd ?? doc.items?.find((item) => item.klpd)?.klpd ?? "";
  return NextResponse.json({
    data: {
      header: {
        requestor: doc.requestor,
        pemohon: doc.pemohon,
        klpd,
        statusRing:
          doc.statusRing ||
          (isSwastaKlpd(klpd) ? "RING 4" : ""),
        segmen: doc.segmen,
        deadline: doc.deadlineUsulan,
        lokasi: doc.lokasi,
        bendera: doc.bendera ?? "",
        catatanHeader: doc.catatan ?? "",
        assignedToUserId: doc.assignedTo?.userId ?? doc.createdBy?.userId ?? "",
      },
      items: doc.items ?? [],
      ...photoView(doc),
      infoId: doc.requestId,
      statusUsulan: doc.statusUsulan ?? "",
      statusAkhir: doc.statusAkhir ?? "",
      tanggalSubmit: doc.tanggalSubmit,
    },
  });
}

export async function PUT(
  req: Request,
  { params } : { params: Promise<{ requestId : string}>}
) {
  const auth = assertLoggedIn(req);
  if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { requestId } = await params;
  const rid = decodeURIComponent(requestId);

  const body = await req.json().catch(() => ({}));
  const header = body?.header ?? {};
  const items: ProductItem[] = Array.isArray(body?.items) ? body.items : [];
  const klpd = String(header.klpd ?? items.find((item) => item.klpd)?.klpd ?? "").trim();
  const statusRing = String(header.statusRing ?? "").trim();
  // Form Quotation (QMS) tidak punya isian ring; nilai yang dikirim tetap harus cocok dengan KLPD.
  const fromQms = header.portal === "qms";
  if (!(fromQms && !statusRing) && !isValidStatusRing(klpd, statusRing)) {
    return NextResponse.json(
      { error: "Status Ring tidak sesuai dengan KLPD" },
      { status: 400 },
    );
  }
  const categories = await categoryKeys((await clientPromise).db(getDbName()));
  const productFieldsError = validateProductFields(items, klpd, categories);
  if (productFieldsError) {
    return NextResponse.json({ error: productFieldsError }, { status: 400 });
  }
  const photoValidation =
    body?.brandPhotos === undefined && body?.brandPhotoUploads === undefined
      ? null
      : validateBrandPhotos(body.brandPhotos, items);
  if (photoValidation && !photoValidation.ok) {
    return NextResponse.json(
      { error: photoValidation.error },
      { status: 400 },
    );
  }

  const requestor = String(header.requestor ?? "").trim();
  const pemohon = String(header.pemohon ?? "").trim();
  const segmen = String(header.segmen ?? "").trim();
  const deadlineUsulan = String(header.deadline ?? "").trim();
  const lokasi = String(header.lokasi ?? "").trim();
  const catatan = String(header.catatanHeader ?? "").trim();
  const bendera = String(header.bendera ?? "").trim();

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
  const minDays = fromQms ? 0 : 3;
  if (diffDays < minDays) {
    return NextResponse.json(
      { error: minDays ? "Deadline usulan minimal 3 hari dari hari ini" : "Deadline usulan tidak boleh sebelum hari ini" },
      { status: 400 },
    );
  }

  const client = await clientPromise;
  const db = client.db(getDbName());
  const col = db.collection<EProcDoc>("eproc_requests");

  const existing = await col.findOne(
    { requestId: rid },
    { projection: { _id: 0 } },
  );
  if (!existing) {
    return NextResponse.json(
      { error: "Request tidak ditemukan" },
      { status: 404 },
    );
  }

  if (!canAccess(auth.session, existing)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }


  const statusAkhirNow = (existing.statusAkhir || "").trim().toLowerCase();
  if (statusAkhirNow === "rilis kontrak") {
    return NextResponse.json(
      { error: "Request sudah rilis kontrak, tidak bisa di edit" },
      { status: 409 },
    );
  }

  const now = new Date();

  // =========================
  // Resolve target assignment
  // =========================
  const assignedToUserIdRaw = String(header.assignedToUserId ?? "").trim();
  let assignedTo = existing.assignedTo;

  if (assignedToUserIdRaw) {
    if (isLeaderRole(auth.session.role)) {
      const allowed = await getLeaderAllowedUserIds(db, auth.session.userId);
      if (!allowed.includes(assignedToUserIdRaw)) {
        return NextResponse.json(
          { error: "FORBIDDEN: target bukan anggota team leader" },
          { status: 403 },
        );
      }
    }

    if (can("request.assign.revise", auth.session.role)) {
      if (assignedToUserIdRaw !== auth.session.userId) {
        const u = await getUserLite(db, assignedToUserIdRaw);
        if (!u)
          return NextResponse.json(
            { error: "Target user tidak ditemukan" },
            { status: 404 },
          );
        if (u.role !== "SALES" && !isLeaderRole(u.role)) {
          return NextResponse.json(
            {
              error: `FORBIDDEN: ${auth.session.role} hanya boleh assign ke SALES/LEADER`,
            },
            { status: 403 },
          );
        }
      }
    }

    const u = await getUserLite(db, assignedToUserIdRaw);
    if (u) {
      assignedTo = u;
    }
  }

  // TRACK HISTORY
  const historyDetails: string[] = [];

  if (existing.requestor !== requestor) {
    historyDetails.push(`Requestor: "${existing.requestor}" -> "${requestor}"`);
  }
  if (existing.pemohon !== pemohon) {
    historyDetails.push(`Pemohon: "${existing.pemohon}" -> "${pemohon}"`);
  }
  if (existing.segmen !== segmen) {
    historyDetails.push(`Segmen: "${existing.segmen}" -> "${segmen}"`);
  }
  if ((existing.lokasi || "") !== lokasi) {
    historyDetails.push(`Lokasi: "${existing.lokasi || ""}" -> "${lokasi}"`);
  }
  if ((existing.deadlineUsulan || "") !== deadlineUsulan) {
    historyDetails.push(
      `Deadline: "${existing.deadlineUsulan || ""}" -> "${deadlineUsulan}"`,
    );
  }
  if ((existing.catatan || "") !== catatan) {
    historyDetails.push(
      `Catatan Header: "${existing.catatan || ""}" -> "${catatan}"`,
    );
  }
  if ((existing.bendera || "") !== bendera) {
    historyDetails.push(`Bendera: "${existing.bendera || ""}" -> "${bendera}"`);
  }
  const previousKlpd =
    existing.klpd ?? existing.items?.find((item) => item.klpd)?.klpd ?? "";
  if ((previousKlpd || "") !== klpd) {
    historyDetails.push(`KLPD: "${previousKlpd || ""}" -> "${klpd}"`);
  }
  if ((existing.statusRing || "") !== statusRing) {
    historyDetails.push(
      `Status Ring: "${existing.statusRing || ""}" -> "${statusRing}"`,
    );
  }

  // Items tracking
  const oldItems = existing.items || [];
  const newItems = items || [];

  const oldMap = new Map(oldItems.map((i) => [i.id, i]));
  const newMap = new Map(newItems.map((i) => [i.id, i]));

  // Check new and updated items
  newItems.forEach((nItem) => {
    const oItem = oldMap.get(nItem.id);
    if (!oItem) {
      if (nItem.qty > 0) {
        historyDetails.push(
          `Item Ditambahkan: "${nItem.merek}" (Kategori: ${nItem.subKategori}, Qty: ${nItem.qty})`,
        );
      }
    } else {
      if (oItem.qty > 0 && nItem.qty === 0) {
        historyDetails.push(`Item Dihapus (Qty -> 0): "${nItem.merek}"`);
      } else if (nItem.qty > 0) {
        // Did fields change?
        const itemChanges = [];
        if (oItem.merek !== nItem.merek)
          itemChanges.push(`Merek ("${oItem.merek}" -> "${nItem.merek}")`);
        if (oItem.kategori !== nItem.kategori)
          itemChanges.push(
            `Grup Kategori ("${oItem.kategori || ""}" -> "${nItem.kategori || ""}")`,
          );
        if (oItem.subKategori !== nItem.subKategori)
          itemChanges.push(
            `Sub-kategori ("${oItem.subKategori}" -> "${nItem.subKategori}")`,
          );
        if (oItem.qty !== nItem.qty)
          itemChanges.push(`Qty (${oItem.qty} -> ${nItem.qty})`);
        if (oItem.paguPerItem !== nItem.paguPerItem)
          itemChanges.push(
            `Pagu (${oItem.paguPerItem} -> ${nItem.paguPerItem})`,
          );
        for (const [key, label] of [
          ["spesifikasi", "Spesifikasi"],
          ["klpd", "KLPD"],
          ["linkInaproc", "Link Inaproc"],
          ["linkEcom", "Link E-Commerce"],
        ] as const) {
          if ((oItem[key] ?? "") !== (nItem[key] ?? "")) itemChanges.push(`${label} diubah`);
        }

        if (itemChanges.length > 0) {
          historyDetails.push(
            `Item Diubah ("${oItem.merek || nItem.merek}"): ${itemChanges.join(", ")}`,
          );
        }
      }
    }
  });

  const photos = photoValidation?.ok
    ? await resolvePhotos({
        db,
        requestId: rid,
        userId: auth.session.userId,
        photos: photoValidation.photos,
        uploads: body.brandPhotoUploads,
        items,
        existing,
      })
    : null;
  if (photos && !photos.ok) {
    return NextResponse.json({ error: photos.error }, { status: 400 });
  }
  if (photos && JSON.stringify(photos.brandPhotoKeys ?? {}) !== JSON.stringify(existing.brandPhotoKeys ?? {})) {
    historyDetails.push("Foto produk diperbarui");
  }
  const updateDoc: any = {
    $set: {
      requestor,
      pemohon,
      klpd,
      statusRing,
      segmen,
      deadlineUsulan,
      lokasi,
      catatan,
      bendera,
      items,
      updatedAt: now,
    },
  };
  if (photos) {
    updateDoc.$set.brandPhotos = photos.brandPhotos;
    updateDoc.$set.brandPhotoKeys = photos.brandPhotoKeys;
  }

  if (historyDetails.length > 0) {
    const actorName = auth.session.fullName || auth.session.username || "User";
    updateDoc.$push = {
      history: {
        action: "Revisi Request",
        actor: actorName,
        timestamp: now,
        details: historyDetails,
      },
    };
  }

  const rawResult = await col.findOneAndUpdate(
    {
      requestId: rid,
    },
    updateDoc,
    {
      returnDocument: "after",
      projection: { _id: 0 },
    } as any,
  );

  const updated = (rawResult as any)?.value ?? rawResult ?? null;

  if (!updated) {
    return NextResponse.json(
      { error: "Tidak bisa revisi (sudah diambil admin / tidak ditemukan)" },
      { status: 409 },
    );
  }

  // Notifikasi untuk revisi (jika ada perubahan)
  if (historyDetails.length > 0) {
    try {
      await notifyQms(db, (await eprocAdminIds(db)).filter((id) => id !== auth.session.userId), {
        title: `Revisi Request E-Procurement (${rid})`,
        message: `Ada revisi pada request e-procurement dari ${updated.requestor || "User"}. ${historyDetails.length} perubahan dicatat.`,
        link: "/qms/inbox",
        requestId: rid,
        kind: "request",
      });
      await notifyRequestParties(db, updated, auth.session.userId, {
        title: `Revisi Request E-Procurement (${rid})`,
        message: `${historyDetails.length} perubahan dicatat oleh ${auth.session.fullName || "User"}.`,
        link: `/qms/sales/eproc/${encodeURIComponent(rid)}`,
        requestId: rid,
      });
    } catch (err) {
      console.error("Gagal mengirim notifikasi revisi e-proc:", err);
    }
  }

  // Object lama dihapus hanya setelah dokumen tidak merujuknya lagi.
  if (photos) await deletePhotos(unusedByProposal(photos.removed, existing.usulanSales?.items));

  return NextResponse.json({ data: { ...updated, ...photoView(updated) } });
}
