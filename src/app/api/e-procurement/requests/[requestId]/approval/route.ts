import { NextResponse } from "next/server";

import { APPROVAL_ROLES, PROPOSAL_STATUS_BY_FINAL, describeItemEdit, parseApprovalEdit } from "@/lib/approval-edit";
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

    if (parsed.value.kind === "offers") {
      const result = await updateOfferPrices(db, auth.session, requestId, parsed.value);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ data: { usulanSales: result.proposal } });
    }

    const items: RequestItem[] = Array.isArray(doc.items) ? doc.items : [];

    if (parsed.value.kind === "final") {
      const { statusAkhir } = parsed.value;
      const allDone =
        proposalOnly ||
        items.length > 0 && items.every((it) => String(it.statusBarangAdmin ?? "").toLowerCase() === "done");
      if (statusAkhir && !allDone) {
        return NextResponse.json({ error: "Semua barang harus Done dulu" }, { status: 409 });
      }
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
      return NextResponse.json({ data: { statusAkhir } });
    }

    const edit = parsed.value.item;
    const current = items.find((it) => it.id === edit.id);
    if (!current) return NextResponse.json({ error: "Barang tidak ditemukan" }, { status: 404 });

    const changes = describeItemEdit(current, edit);
    if (changes.length > 0) {
      const now = new Date();
      // Tanggal proses/selesai dicatat seperti pada admin-response saat status barang berubah.
      const stamped: Record<string, unknown> = { ...current, ...edit };
      const status = String(edit.statusBarangAdmin ?? "").toLowerCase();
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
    return NextResponse.json({ data: { item: edit } });
  } catch (e) {
    console.error("Gagal menyimpan perubahan approval", e);
    return NextResponse.json({ error: "Gagal menyimpan perubahan" }, { status: 500 });
  }
}
