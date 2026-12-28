import { NextResponse } from "next/server";
import { notifyRequestParties } from "@/lib/qms-notifications";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn } from "@/lib/auth-server";
import { withKategori } from "@/lib/category-mapping";
import { categoryStatus, categoryStatusFromItems } from "@/lib/e-procurement-claims";
import { can } from "@/lib/permissions";
import { QMS_FINAL_STATUSES, deriveFinalStatus } from "@/lib/approval-edit";
import { cleanAltProducts, cleanAltVendors, realisasiMatchesQty } from "@/lib/qms-tasks";
import type { SpecialistCategory } from "@/lib/roles";

async function getParams<T>(ctx: { params: T | Promise<T> }) {
  return await Promise.resolve(ctx.params);
}

export async function PUT(
  req: Request,
  { params } : { params: Promise<{ requestId : string}>}
) {
  const auth = assertLoggedIn(req);
  if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status });

  // Hanya ADMIN, SUPERADMIN, dan ADMIN_SPECIALIST (dibatasi ke kategori klaimnya di bawah)
  if (!can("request.adminResponse", auth.session.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const { requestId } = await params;
  const rid = decodeURIComponent(requestId);

  const body = await req.json().catch(() => ({}));

  const perusahaan = String(body.perusahaan ?? "").trim();
  const statusAkhirInput = String(body.statusAkhir ?? "").trim();
  // Financial & Contract Fields
  const tanggalKontrak = String(body.tanggalKontrak ?? "").trim();
  const nominalKontrakRaw = Number(body.nominalKontrak);
  const nominalKontrak = isNaN(nominalKontrakRaw) ? 0 : nominalKontrakRaw;

  // Catatan Admin global digantikan fallback/di-ignore.
  // We keep it in DB schema as optional but stop getting it globally.
  const CATATAN_GLOBAL_OBSOLETE = "";

  const tanggalPembayaran = String(body.tanggalPembayaran ?? "").trim();
  const nominalPembayaranRaw = Number(body.nominalPembayaran);
  const nominalPembayaran = isNaN(nominalPembayaranRaw)
    ? 0
    : nominalPembayaranRaw;

  const incomingItems = Array.isArray(body.items) ? body.items : [];

  const client = await clientPromise;
  const db = client.db(getDbName());
  const col = db.collection("eproc_requests");

  const existing = await col.findOne({ requestId: rid });
  if (!existing) {
    return NextResponse.json(
      { error: "Request tidak ditemukan" },
      { status: 404 },
    );
  }

  // Jika ADMIN biasa, pastikan dia yang ambil request-nya
  if (auth.session.role === "ADMIN") {
    if (existing.takenByAdminId !== auth.session.userId) {
      return NextResponse.json(
        {
          error:
            "Hanya Admin yang mengambil request yang dapat mengubah statusnya",
        },
        { status: 403 },
      );
    }
  }

  // Admin Specialist hanya boleh mengubah item kategori yang sudah dia klaim.
  const scopeGroups: SpecialistCategory[] | null =
    auth.session.role === "ADMIN_SPECIALIST"
      ? Object.keys(existing.claims ?? {}).filter(
          (g) => existing.claims?.[g]?.userId === auth.session.userId,
        )
      : null;
  if (scopeGroups && scopeGroups.length === 0) {
    return NextResponse.json(
      { error: "Ambil kategori request ini terlebih dahulu" },
      { status: 403 },
    );
  }

  const existingItems = existing.items || [];
  const now = new Date();

  // Merge items to manage tanggalProses and tanggalDone. Item di luar klaim specialist tidak diubah.
  const kategoriById = new Map<string, string>(
    scopeGroups === null
      ? []
      : (await withKategori<any>(db, existingItems)).map((it): [string, string] => [
          it.id,
          it.kategori,
        ]),
  );
  const editable =
    scopeGroups === null
      ? incomingItems
      : incomingItems.filter((inItem: any) =>
          scopeGroups.includes(kategoriById.get(inItem.id) as SpecialistCategory),
        );
  let invalidDone = "";
  const merged = editable.map((inItem: any) => {
    const exItem = existingItems.find((e: any) => e.id === inItem.id) || {};
    const outItem = { ...inItem };

    // Preserve existing dates
    if (exItem.tanggalProses) outItem.tanggalProses = exItem.tanggalProses;
    if (exItem.tanggalDone) outItem.tanggalDone = exItem.tanggalDone;

    // Penilaian Leader hanya diubah lewat halaman approval; salinan klien bisa usang atau disuntik.
    if (exItem.statusApprovalItem === undefined) delete outItem.statusApprovalItem;
    else outItem.statusApprovalItem = exItem.statusApprovalItem;

    // Feedback Leader juga hanya diubah lewat halaman approval.
    if (exItem.feedbackLeader === undefined) delete outItem.feedbackLeader;
    else outItem.feedbackLeader = exItem.feedbackLeader;

    // Check if status changed
    const oldStatus = (exItem.statusBarangAdmin || "").toLowerCase();
    const newStatus = (inItem.statusBarangAdmin || "").toLowerCase();

    // Admin Specialist: Done hanya bila realisasi pengajuan = qty (qty dari data tersimpan, bukan kiriman klien).
    if (
      scopeGroups !== null &&
      newStatus === "done" &&
      (oldStatus !== "done" || Number(inItem.realisasiPengajuan) !== Number(exItem.realisasiPengajuan)) &&
      !realisasiMatchesQty({ qty: exItem.qty, realisasiPengajuan: inItem.realisasiPengajuan })
    ) {
      invalidDone = `Barang ${exItem.merek || exItem.subKategori || inItem.id} tidak bisa Done: realisasi pengajuan harus sama dengan qty (${exItem.qty ?? 0})`;
    }

    if (newStatus !== oldStatus) {
      if (newStatus === "progress" && !outItem.tanggalProses) {
        outItem.tanggalProses = now;
      }
      if (newStatus === "done" && !outItem.tanggalDone) {
        outItem.tanggalDone = now;
      }
    }

    // New: Per-item Catatan Admin
    if (inItem.catatanAdminItem !== undefined) {
      outItem.catatanAdminItem = String(inItem.catatanAdminItem).trim();
    }

    // New: Per-item Perusahaan Admin
    if (inItem.perusahaanAdminItem !== undefined) {
      outItem.perusahaanAdminItem = String(inItem.perusahaanAdminItem).trim();
    }

    // New: Per-item Vendor Admin (supplier untuk perusahaanAdminItem)
    if (inItem.vendorAdminItem !== undefined) {
      outItem.vendorAdminItem = String(inItem.vendorAdminItem).trim();
    }

    if (inItem.vendorAlternatif !== undefined) {
      outItem.vendorAlternatif = cleanAltVendors(inItem.vendorAlternatif);
    }
    if (inItem.produkAlternatif !== undefined) {
      outItem.produkAlternatif = cleanAltProducts(inItem.produkAlternatif);
    }

    return outItem;
  });

  if (invalidDone) return NextResponse.json({ error: invalidDone }, { status: 400 });

  const items =
    scopeGroups === null
      ? merged
      : existingItems.map((ex: any) => merged.find((m: any) => m.id === ex.id) ?? ex);

  // Backward compatibility: set global perusahaan to the first item's vendor if available
  const finalPerusahaan =
    items.length > 0 ? items[0].perusahaanAdminItem || perusahaan : perusahaan;

  // Auto-calculate statusAkhir
  let computedStatus = "Masuk";
  if (items && items.length > 0) {
    const total = items.length;
    let countDone = 0;
    let countProgress = 0;
    let countHold = 0;
    let countCancel = 0;
    let countPartial = 0;

    for (const it of items) {
      const st = (it.statusBarangAdmin || "").toLowerCase();
      if (st === "done") countDone++;
      else if (st === "progress") countProgress++;
      else if (st === "hold") countHold++;
      else if (st === "cancel") countCancel++;
      else if (st === "partial") countPartial++;
    }

    if (countProgress > 0) {
      computedStatus = "Proses";
    } else if (countDone === total) {
      computedStatus = "Done";
    } else if (countDone > 0 && countDone + countHold + countCancel === total) {
      // Ada yang done, sisanya cuma hold/cancel
      computedStatus = "Done";
    } else if (countCancel === total) {
      // ✅ Jika semuanya cancel
      computedStatus = "Cancel";
    } else if (countHold === total) {
      // ✅ Jika semuanya hold
      computedStatus = "Hold";
    } else if (countDone > 0 || countHold > 0 || countCancel > 0 || countPartial > 0) {
      // fallback if there's a mix but no progress and not matching above
      computedStatus = "Proses";
    }
  }

  // Admin Specialist tidak mengubah perusahaan, statusAkhir, kontrak, atau pembayaran (milik ADMIN).
  const setPayload: any = {
    catatanAdmin: CATATAN_GLOBAL_OBSOLETE, // Blank out the old one
    items,
    statusUsulan: computedStatus,
    updatedAt: now,
  };

  // Track timestamp when status usulan becomes resolved (Done/Cancel/Hold) for PIC avg response time
  const isResolved = computedStatus === "Done" || computedStatus === "Cancel" || computedStatus === "Hold";
  if (isResolved && !existing.statusUsulanResolvedAt) {
    setPayload.statusUsulanResolvedAt = now;
  } else if (!isResolved) {
    // Reset if status reverted to non-resolved (e.g. back to Proses)
    setPayload.statusUsulanResolvedAt = null;
  }

  // Status tiap kategori yang diklaim mengikuti status barangnya (Done/Cancel, atau kembali Drafting).
  const taggedItems = await withKategori<any>(db, items);
  for (const group of scopeGroups ?? Object.keys(existing.claims ?? {})) {
    const groupItems = taggedItems.filter((it: any) => it.kategori === group);
    const next = categoryStatusFromItems(groupItems, categoryStatus(existing.claims ?? {}, group as SpecialistCategory));
    if (groupItems.length > 0 && next) {
      setPayload[`claims.${group}.status`] = next;
      if (next !== categoryStatus(existing.claims ?? {}, group as SpecialistCategory)) setPayload[`claims.${group}.statusAt`] = now;
    }
  }

  // SPH yang sudah dirilis harus tetap sesuai barang Done + Approve: status barang berubah -> RILIS/PARTIAL ikut menyesuaikan.
  const currentFinal = String(existing.statusAkhir ?? "");
  const reconciled = ["RILIS SPH", "PARTIAL SPH"].includes(currentFinal) ? deriveFinalStatus(items) : currentFinal;
  if (reconciled !== currentFinal) {
    if (scopeGroups !== null) setPayload.statusAkhir = reconciled;
    if (reconciled === "RILIS SPH") setPayload.sphReleasedAt = now;
  }

  if (scopeGroups === null) {
    let finalStatusAkhir = computedStatus === "Done" ? statusAkhirInput : "";
    // Status akhir dari Leader (RILIS SPH, dll.) tidak dihapus oleh simpan Admin; hanya status Admin yang menggantinya.
    const leaderStatus = reconciled;
    if (!finalStatusAkhir && (QMS_FINAL_STATUSES as readonly string[]).includes(leaderStatus)) finalStatusAkhir = leaderStatus;
    const isRilisKontrak = finalStatusAkhir.toUpperCase() === "RILIS KONTRAK";
    const isTerbitBast = finalStatusAkhir.toUpperCase() === "TERBIT BAST";

    setPayload.perusahaan = finalPerusahaan;
    setPayload.statusAkhir = finalStatusAkhir;

    // Only bind finance fields if the status allows it
    if (isRilisKontrak || isTerbitBast) {
      setPayload.tanggalKontrak = tanggalKontrak;
      setPayload.nominalKontrak = nominalKontrak;
    } else {
      // Clear out if downgraded
      setPayload.tanggalKontrak = "";
      setPayload.nominalKontrak = 0;
    }

    if (isTerbitBast) {
      setPayload.tanggalPembayaran = tanggalPembayaran;
      setPayload.nominalPembayaran = nominalPembayaran;
    } else {
      // Clear out if downgraded
      setPayload.tanggalPembayaran = "";
      setPayload.nominalPembayaran = 0;
    }
  }

  const rawResult = await col.findOneAndUpdate(
    { requestId: rid },
    { $set: setPayload },
    { returnDocument: "after", projection: { _id: 0 } },
  );

  const updated = rawResult?.value ?? rawResult ?? null;

  if (!updated) {
    return NextResponse.json(
      { error: "Gagal menyimpan response admin" },
      { status: 500 },
    );
  }

  const savedItems = Array.isArray(updated.items)
    ? (updated.items as Array<{ subKategori?: string }>)
    : [];
  await notifyRequestParties(db, updated, auth.session.userId, {
    title: "Pengerjaan Request Diperbarui",
    message: `${rid} diperbarui oleh ${auth.session.fullName || "admin"}`,
    link: `/qms/sales/eproc/${encodeURIComponent(rid)}`,
    requestId: rid,
  });

  const data = Array.isArray(updated.items)
    ? { ...updated, items: await withKategori(db, savedItems) }
    : updated;

  return NextResponse.json({ data });
}
