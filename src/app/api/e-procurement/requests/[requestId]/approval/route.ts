import { NextResponse } from "next/server";

import { APPROVAL_ROLES, PROPOSAL_STATUS_BY_FINAL, deriveFinalStatus, describeItemEdit, parseApprovalEdit } from "@/lib/approval-edit";
import { assertRole } from "@/lib/auth-server";
import { canViewRequest } from "@/lib/eproc-access";
import { notifyRequestParties } from "@/lib/qms-notifications";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { SALES_PROPOSAL_SOURCE } from "@/lib/sales-proposal";
import { updateOfferPrices } from "@/lib/sales-proposal-store";

export const runtime = "nodejs";

type RequestItem = Record<string, unknown> & { id?: string; merek?: string };

/** Koreksi harga/catatan dan status akhir dari halaman approval; status usulan tidak berubah. */
export async function PATCH(req: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const auth = assertRole(req, APPROVAL_ROLES);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const parsed = parseApprovalEdit(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const requestId = decodeURIComponent((await params).requestId);
    const db = (await clientPromise).db(getDbName());
    const col = db.collection("eproc_requests");
    const doc = await col.findOne({ requestId });
    if (!doc) return NextResponse.json({ error: "Request tidak ditemukan" }, { status: 404 });
    if (!(await canViewRequest(db, auth.session, doc))) {
      return NextResponse.json({ error: "Request ini di luar akses Anda" }, { status: 403 });
    }

    // Usulan sales murni tidak punya barang request; T&C-nya satu dengan T&C usulan, dan statusnya tidak bergantung barang.
    const proposalOnly = doc.source === SALES_PROPOSAL_SOURCE && !!doc.usulanSales;

    const applyFinal = async (statusAkhir: string) => {
      if (statusAkhir !== String(doc.statusAkhir ?? "")) {
        const now = new Date();
        const statusUsulan = proposalOnly ? (PROPOSAL_STATUS_BY_FINAL[statusAkhir] ?? null) : undefined;
        await col.updateOne(
          { requestId },
          { $set: { statusAkhir, ...(statusAkhir === "RILIS SPH" ? { sphReleasedAt: now } : {}), ...(statusUsulan !== undefined ? { statusUsulan } : {}), updatedAt: now } },
        );
        await db.collection("eproc_history").insertOne({
          requestId,
          action: `Status akhir: ${doc.statusAkhir || "-"} -> ${statusAkhir || "-"}${statusUsulan ? `; status usulan: ${statusUsulan}` : ""}`,
          at: now,
          by: auth.session.fullName,
        });
        await notifyRequestParties(db, doc, auth.session.userId, {
          title: "Status Akhir Request",
          message: `${requestId} · status akhir: ${statusAkhir || "-"}`,
          link: `/qms/sales/${proposalOnly ? "usulan" : "eproc"}/${encodeURIComponent(requestId)}`,
          requestId,
        });
      }
    };

    if (parsed.value.kind === "terms") {
      const now = new Date();
      await col.updateOne(
        { requestId },
        { $set: { ...(proposalOnly ? { "usulanSales.terms": parsed.value.terms } : { termsSph: parsed.value.terms }), updatedAt: now } },
      );
      await db.collection("eproc_history").insertOne({
        requestId,
        action: `Term & Condition surat penawaran diperbarui (${parsed.value.terms.length} butir)`,
        at: now,
        by: auth.session.fullName,
      });
      return NextResponse.json({ data: { terms: parsed.value.terms } });
    }

    if (parsed.value.kind === "feeMargin") {
      const { items: edits } = parsed.value;
      const now = new Date();
      const byId = new Map(edits.map((e) => [e.id, e]));
      const changed: Record<string, unknown>[] = [];
      const items = ((doc.items ?? []) as RequestItem[]).map((it) => {
        const e = byId.get(String(it.id));
        if (!e || String(it.statusBarangAdmin ?? "").toLowerCase() === "cancel") return it;
        // Margin yang terisi menggantikan harga jual satuan manual.
        const next = { ...it, marginPct: e.marginPct, feeDinasPct: e.feeDinasPct, feeSalesPct: e.feeSalesPct, feeLeaderSalesPct: e.feeLeaderSalesPct, hargaJualSatuan: e.marginPct !== "" ? "" : e.hargaJualSatuan, hargaJualTermasukPpn: e.hargaJualTermasukPpn };
        changed.push({ id: it.id, marginPct: next.marginPct, feeDinasPct: next.feeDinasPct, feeSalesPct: next.feeSalesPct, feeLeaderSalesPct: next.feeLeaderSalesPct, hargaJualSatuan: next.hargaJualSatuan, hargaJualTermasukPpn: next.hargaJualTermasukPpn });
        return next;
      });
      await col.updateOne({ requestId }, { $set: { items, updatedAt: now } });
      await db.collection("eproc_history").insertOne({
        requestId,
        action: `Margin & fee diperbarui untuk ${changed.length} barang`,
        at: now,
        by: auth.session.fullName,
      });
      return NextResponse.json({ data: { items: changed } });
    }

    if (parsed.value.kind === "ongkir") {
      const byId = new Map(parsed.value.items.map((e) => [e.id, e.ongkir]));
      const now = new Date();
      const changed: { id: string; ongkir: number }[] = [];
      const items = ((doc.items ?? []) as RequestItem[]).map((it) => {
        const ongkir = byId.get(String(it.id));
        if (ongkir === undefined) return it;
        changed.push({ id: String(it.id), ongkir });
        return { ...it, ongkir };
      });
      if (changed.length === 0) return NextResponse.json({ error: "Barang tidak ditemukan" }, { status: 404 });
      await col.updateOne({ requestId }, { $set: { items, updatedAt: now } });
      await db.collection("eproc_history").insertOne({
        requestId,
        action: `Ongkir diperbarui untuk ${changed.length} barang`,
        at: now,
        by: auth.session.fullName,
      });
      return NextResponse.json({ data: { items: changed } });
    }

    if (parsed.value.kind === "offers") {
      const result = await updateOfferPrices(db, auth.session, requestId, parsed.value);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ data: { usulanSales: result.proposal } });
    }

    const items: RequestItem[] = Array.isArray(doc.items) ? doc.items : [];

    if (parsed.value.kind === "altShow") {
      const { id, index, show } = parsed.value;
      const owner = items.find((it) => it.id === id);
      const alts = Array.isArray(owner?.produkAlternatif) ? (owner.produkAlternatif as Record<string, unknown>[]) : [];
      if (!owner || !alts[index]) return NextResponse.json({ error: "Produk alternatif tidak ditemukan" }, { status: 404 });
      const now = new Date();
      const nextAlts = alts.map((a, n) => (n === index ? { ...a, tampilkanSph: show } : a));
      await col.updateOne(
        { requestId },
        { $set: { items: items.map((it) => (it.id === id ? { ...it, produkAlternatif: nextAlts } : it)), updatedAt: now } },
      );
      await db.collection("eproc_history").insertOne({
        requestId,
        action: `Produk alternatif ${String(alts[index].merek || index + 1)} ${show ? "ditampilkan" : "disembunyikan"} di SPH`,
        at: now,
        by: auth.session.fullName,
      });
      return NextResponse.json({ data: { id, index, show } });
    }

    if (parsed.value.kind === "final") {
      const { statusAkhir } = parsed.value;
      // SPH tidak boleh terbit sebelum ada barang yang selesai dikerjakan; usulan sales tidak punya barang request.
      const releasing = statusAkhir === "RILIS SPH" || statusAkhir === "PARTIAL SPH";
      if (releasing && !proposalOnly && !items.some((it) => String(it.statusBarangAdmin ?? "").toLowerCase() === "done")) {
        return NextResponse.json({ error: "Belum ada barang berstatus Done, SPH belum bisa dirilis" }, { status: 409 });
      }
      await applyFinal(statusAkhir);
      return NextResponse.json({ data: { statusAkhir } });
    }

    const edit = parsed.value.item;
    const current = items.find((it) => it.id === edit.id);
    if (!current) return NextResponse.json({ error: "Barang tidak ditemukan" }, { status: 404 });

    if (edit.feedbackLeader !== undefined && edit.feedbackLeader !== String(current.feedbackLeader ?? "").trim() && !["LEADER_SPECIALIST", "SUPERADMIN"].includes(auth.session.role)) {
      return NextResponse.json({ error: "Feedback hanya bisa diisi Leader Specialist" }, { status: 403 });
    }

    const approvalNow = edit.statusApprovalItem ?? String(current.statusApprovalItem ?? "");
    const feedbackNow = edit.feedbackLeader ?? String(current.feedbackLeader ?? "").trim();
    if ((edit.statusApprovalItem !== undefined || edit.feedbackLeader !== undefined) && approvalNow === "Revisi" && !feedbackNow) {
      return NextResponse.json({ error: "Feedback wajib diisi bila status approval Revisi" }, { status: 400 });
    }

    const changes = describeItemEdit(current, edit);
    if (changes.length > 0) {
      const now = new Date();
      // Tanggal proses/selesai dicatat seperti pada admin-response saat status barang berubah.
      const stamped: Record<string, unknown> = { ...current, ...edit };
      // Leader menandai Revisi: status barang ikut Revisi supaya Admin Specialist melihatnya; hanya saat berpindah ke Revisi.
      if (edit.statusApprovalItem === "Revisi" && String(current.statusApprovalItem ?? "") !== "Revisi" && !edit.statusBarangAdmin) {
        stamped.statusBarangAdmin = "Revisi";
      }
      // Approval keluar dari Revisi: status barang yang ikut Revisi kembali ke Done (kecuali ikut diubah eksplisit).
      if (edit.statusApprovalItem !== undefined && edit.statusApprovalItem !== "Revisi" && String(current.statusApprovalItem ?? "") === "Revisi" && !edit.statusBarangAdmin && String(current.statusBarangAdmin ?? "") === "Revisi") {
        stamped.statusBarangAdmin = "Done";
      }
      const status = String(stamped.statusBarangAdmin ?? "").toLowerCase();
      if (status && status !== String(current.statusBarangAdmin ?? "").toLowerCase()) {
        if (status === "progress" && !current.tanggalProses) stamped.tanggalProses = now;
        if (status === "done" && !current.tanggalDone) stamped.tanggalDone = now;
      }
      await col.updateOne(
        { requestId },
        { $set: { items: items.map((it) => (it.id === edit.id ? stamped : it)), updatedAt: now } },
      );
      await db.collection("eproc_history").insertOne({
        requestId,
        action: `Approval mengubah ${current.merek || "barang"}: ${changes.join("; ")}`,
        at: now,
        by: auth.session.fullName,
      });
      await notifyRequestParties(db, doc, auth.session.userId, {
        title: "Koreksi Approval",
        message: `${requestId} · ${current.merek || "barang"}: ${changes.join("; ")}`,
        link: `/qms/sales/eproc/${encodeURIComponent(requestId)}`,
        requestId,
      });
    }

    // Status akhir request otomatis mengikuti status approval tiap barang.
    let statusAkhir: string | undefined;
    if (!proposalOnly && (edit.statusApprovalItem !== undefined || edit.statusBarangAdmin !== undefined)) {
      const fresh = await col.findOne({ requestId }, { projection: { items: 1, statusAkhir: 1 } });
      statusAkhir = deriveFinalStatus(Array.isArray(fresh?.items) ? fresh.items : []);
      if (statusAkhir !== String(fresh?.statusAkhir ?? "")) await applyFinal(statusAkhir);
    }
    return NextResponse.json({ data: { item: edit, ...(statusAkhir !== undefined && { statusAkhir }) } });
  } catch (e) {
    console.error("Gagal menyimpan perubahan approval", e);
    return NextResponse.json({ error: "Gagal menyimpan perubahan" }, { status: 500 });
  }
}
