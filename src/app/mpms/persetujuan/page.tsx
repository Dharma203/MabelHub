"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useSession } from "@/components/session/SessionProvider";
import { AsyncState, ErrorBox } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { ToneBadge } from "@/components/ui/tone-badge";
import { ViewSwitch } from "@/components/ui/view-switch";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { PR_LABELS, REQUEST_LABELS } from "@/lib/procurement";

import { APPROVAL_PATH, PR_TONES, REQUEST_TONES, api, canApprove, percent, send, type Approvals } from "../shared";

type View = "menunggu" | "diputuskan";
type Decision = {
  type: "sph" | "harga-khusus" | "pr";
  procurementId?: string;
  ref: string;
  decision: "APPROVED" | "REJECTED";
};

export default function PersetujuanPage() {
  const { user } = useSession();
  const allowed = !!user && canApprove(user.role);
  const [data, setData] = useState<Approvals | null>(null);
  const [loadError, setLoadError] = useState("");
  const [view, setView] = useState<View>("menunggu");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<Approvals>("/api/mpms/approvals")
      .then((json) => {
        setData(json);
        setLoadError("");
      })
      .catch((e: Error) => setLoadError(e.message));
  }, []);

  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  async function submit() {
    if (!decision) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/mpms/approvals", send("POST", { ...decision, note }));
      setDecision(null);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const choose = (next: Decision) => {
    setNote("");
    setError("");
    setDecision(next);
  };

  const actions = (type: Decision["type"], procurementId: string, ref: string) => (
    <span key="a" className="row-actions">
      <button type="button" className="primary-button" onClick={() => choose({ type, procurementId, ref, decision: "APPROVED" })}>Setujui</button>
      <button type="button" className="secondary-button" onClick={() => choose({ type, procurementId, ref, decision: "REJECTED" })}>Tolak</button>
    </span>
  );

  const waiting = view === "menunggu";
  const khusus = data?.khusus.filter((r) => (r.status === "PENDING") === waiting) ?? [];
  const prs = data?.pr.filter((r) => (r.status === "MENUNGGU_PERSETUJUAN") === waiting) ?? [];
  const rejecting = decision?.decision === "REJECTED";
  const sph = data?.sph.filter((r) => !r.disetujui === waiting) ?? [];

  return (
    <AsyncState loading={!data && !loadError} error={data ? "" : loadError} onRetry={load}>
      <ViewSwitch
        label="Status persetujuan"
        value={view}
        onChange={setView}
        options={[
          { value: "menunggu", label: "Menunggu" },
          { value: "diputuskan", label: "Sudah diputuskan" },
        ]}
      />
      <Panel kicker="Leader" title="SPH">
        <DataTable
          rows={sph}
          rowKey={(r) => r.number}
          empty="Tidak ada SPH."
          head={["Nomor SPH", "Instansi", "Barang", "Total", "Terbit", waiting ? "Aksi" : "Disetujui"]}
          row={(r) => [
            <span key="n" className="mono">
              {r.number}
              <Link className="cell-note link-button" href={`${APPROVAL_PATH}/${encodeURIComponent(r.requestId)}`}>Lihat request</Link>
            </span>,
            r.instansi,
            <span key="b">
              {r.items.map((i, k) => (
                <span key={k} className="cell-note">{i.nama} · {i.qty.toLocaleString("id-ID")} × {formatRupiah(i.harga)}</span>
              ))}
            </span>,
            formatRupiah(r.total),
            fmtDate(r.issuedAt),
            r.disetujui ? (
              <span key="a">{r.disetujui.by}<span className="cell-note">{fmtDateTime(r.disetujui.at)}</span></span>
            ) : (
              <button key="a" type="button" className="primary-button" onClick={() => choose({ type: "sph", ref: r.number, decision: "APPROVED" })}>
                Setujui
              </button>
            ),
          ]}
        />
      </Panel>
      <Panel kicker="Leader" title="Purchase Requisition">
        <DataTable
          rows={prs}
          rowKey={(r) => r.ref}
          empty="Tidak ada PR."
          head={["Nomor PR", "Proyek", "Barang", "Total", "Margin", "Alasan", "Kebutuhan & kirim", waiting ? "Aksi" : "Keputusan"]}
          row={(r) => [
            <span key="n" className="mono">{r.ref}<span className="cell-note">{r.diajukanOleh} · {fmtDateTime(r.diajukanAt)}</span></span>,
            <span key="p">{r.code}<span className="cell-note">{r.instansi}</span></span>,
            <span key="b">
              {r.items.map((i) => (
                <span key={i.itemId} className="cell-note">{i.nama} · {i.qty.toLocaleString("id-ID")} {i.satuan} × {formatRupiah(i.estimasiHpp)}</span>
              ))}
            </span>,
            formatRupiah(r.items.reduce((sum, i) => sum + i.qty * (i.estimasiHpp ?? 0), 0)),
            percent(r.marginPct),
            r.alasan || "-",
            <span key="k">{fmtDate(r.tanggalKebutuhan)}<span className="cell-note">{r.lokasiKirim}</span></span>,
            waiting ? (
              actions("pr", r.procurementId, r.ref)
            ) : (
              <span key="s">
                <ToneBadge tone={PR_TONES[r.status]}>{PR_LABELS[r.status]}</ToneBadge>
                <span className="cell-note">{r.catatanKeputusan}</span>
              </span>
            ),
          ]}
        />
      </Panel>
      <Panel kicker="Leader" title="Harga Khusus">
        <DataTable
          rows={khusus}
          rowKey={(r) => r.ref}
          empty="Tidak ada pengajuan harga khusus."
          head={["Proyek", "Barang", "Harga SPH", "Deal Price", "Diminta", "Alasan", "Diajukan", waiting ? "Aksi" : "Keputusan"]}
          row={(r) => [
            <span key="p">{r.code}<span className="cell-note">{r.instansi}</span></span>,
            <span key="b">{r.barang}<span className="cell-note">{r.qty.toLocaleString("id-ID")} {r.satuan}</span></span>,
            formatRupiah(r.hargaSph),
            formatRupiah(r.dealPrice),
            formatRupiah(r.hargaDiminta),
            r.alasan,
            <span key="d">{fmtDateTime(r.diajukanAt)}<span className="cell-note">{r.diajukanOleh}</span></span>,
            waiting ? (
              actions("harga-khusus", r.procurementId, r.ref)
            ) : (
              <span key="s">
                <ToneBadge tone={REQUEST_TONES[r.status]}>{REQUEST_LABELS[r.status]}</ToneBadge>
                <span className="cell-note">{r.catatanKeputusan}</span>
              </span>
            ),
          ]}
        />
      </Panel>
      {decision && (
        <Modal
          title={rejecting ? "Tolak Pengajuan" : "Setujui Pengajuan"}
          kicker={decision.type === "sph" ? decision.ref : undefined}
          onClose={() => setDecision(null)}
          busy={busy}
        >
          {error && <ErrorBox message={error} />}
          {decision.type === "sph" ? (
            <p className="section-note">SPH ini akan berstatus Released dan masuk ke Admin Procurement.</p>
          ) : (
            <div className="form-grid">
              <div className="field wide">
                <label htmlFor="catatan">{rejecting ? "Alasan penolakan" : "Catatan (opsional)"}</label>
                <textarea id="catatan" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
          )}
          <div className="form-actions">
            <button type="button" className="secondary-button" disabled={busy} onClick={() => setDecision(null)}>Batal</button>
            <button type="button" className="primary-button" disabled={busy || (rejecting && !note.trim())} onClick={() => void submit()}>
              {busy ? "Menyimpan…" : rejecting ? "Tolak" : "Setujui"}
            </button>
          </div>
        </Modal>
      )}
    </AsyncState>
  );
}
