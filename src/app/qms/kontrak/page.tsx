"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BsDownload, BsEye, BsTrash, BsUpload } from "react-icons/bs";

import { useSession } from "@/components/session/SessionProvider";
import { AsyncState } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";
import { ToneBadge, type BadgeTone } from "@/components/ui/tone-badge";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import type { KontrakRow } from "@/lib/kontrak";
import { NEGOTIATION_LABELS, type NegotiationStatus } from "@/lib/procurement";

import { useQms } from "../qms-context";
import { FileViewer, type ViewedFile } from "./file-viewer";
import { sphPdf } from "./sph-pdf";
import { UploadModal } from "./upload-modal";

const TONE: Record<NegotiationStatus, BadgeTone> = { BELUM: "todo", NEGOSIASI: "progress", DEAL: "completed", BATAL: "cancelled" };

export default function KontrakPage() {
  const { notify } = useQms();
  const { user } = useSession();
  // Sales hanya melihat miliknya sendiri, jadi kolom ini hanya berguna untuk Leader Sales.
  const showRequestor = user?.role === "LEADER_SALES";
  const [rows, setRows] = useState<KontrakRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<{ kind: "sph" | "docs" | "upload"; id: string } | null>(null);
  const [viewer, setViewer] = useState<ViewedFile | null>(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/qms/kontrak", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as { data?: KontrakRow[]; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal memuat kontrak");
      setRows(json.data);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat kontrak");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- muat data awal sekali dari API
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((r) => [r.code, ...r.kontraks.map((k) => k.nomor), r.judul, r.requestor, r.instansi].some((v) => String(v ?? "").toLowerCase().includes(needle)));
  }, [rows, q]);

  const open = rows.find((r) => r._id === modal?.id);

  // Modal di bawah pratinjau tidak ikut tertutup oleh Esc yang sama.
  const closeModal = () => !viewer && setModal(null);

  async function downloadSphRow(number: string, load: () => ReturnType<typeof sphPdf>) {
    setBusy(number);
    try {
      const pdf = await load();
      const link = document.createElement("a");
      link.href = pdf.url;
      link.download = pdf.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(pdf.url), 60_000);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal mengunduh SPH", "error");
    } finally {
      setBusy("");
    }
  }

  async function remove(url: string, name: string) {
    if (!window.confirm(`Hapus file "${name}"?`)) return;
    setBusy(url);
    try {
      const res = await fetch(url, { method: "DELETE" });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Gagal menghapus file");
      await load();
      notify("File dihapus");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menghapus file", "error");
    } finally {
      setBusy("");
    }
  }

  return (
    <Panel kicker="Proyek" title="Kontrak">
      <AsyncState loading={loading} error={error} onRetry={() => void load()}>
        <SearchBox value={q} onChange={setQ} placeholder={showRequestor ? "Cari kode proyek, no kontrak, proyek, requestor, pemohon" : "Cari kode proyek, no kontrak, proyek, pemohon"} />
        <DataTable
          rows={shown}
          rowKey={(r) => r._id}
          empty={q ? "Tidak ada kontrak yang cocok." : "Belum ada kontrak."}
          head={["Kode Proyek", "Proyek", ...(showRequestor ? ["Requestor"] : []), "Pemohon", "Status", "SPH", "Kontrak", "Dokumentasi Proyek"]}
          row={(r) => [
            <span key="code" className="mono">{r.code}</span>,
            r.judul || "-",
            ...(showRequestor ? [r.requestor || "-"] : []),
            r.instansi || "-",
            <ToneBadge key="st" tone={TONE[r.status as NegotiationStatus] ?? "normal"}>
              {NEGOTIATION_LABELS[r.status as NegotiationStatus] ?? r.status}
            </ToneBadge>,
            <div key="sph" className="row-actions row-sph-kontrak">
              <button type="button" className="icon-button act-flow" aria-label={`Lihat SPH ${r.code}`} title="Lihat daftar SPH" onClick={() => setModal({ kind: "sph", id: r._id })}>
                <BsEye aria-hidden />
              </button>
            </div>,
            r.kontraks.length ? <span key="ktr">{r.kontraks.map((k) => <span key={k.nomor} className="cell-note mono">{k.nomor}</span>)}</span> : "-",
            <div key="doc" className="row-actions">
              <button
                type="button"
                className="icon-button act-edit"
                aria-label={`Unggah dokumentasi ${r.code}`}
                title="Unggah dokumentasi"
                onClick={() => setModal({ kind: "upload", id: r._id })}
              >
                <BsUpload aria-hidden />
              </button>
              <button
                type="button"
                className="icon-button act-download"
                disabled={r.documents.length === 0}
                aria-label={`Lihat ${r.documents.length} dokumentasi ${r.code}`}
                title={r.documents.length ? `Lihat ${r.documents.length} file` : "Belum ada dokumentasi"}
                onClick={() => setModal({ kind: "docs", id: r._id })}
              >
                <BsEye aria-hidden />
              </button>
            </div>,
          ]}
        />
      </AsyncState>
      {open && modal?.kind === "upload" && (
        <UploadModal contractId={open._id} code={open.code} onUploaded={load} onClose={() => setModal(null)} />
      )}
      {open && modal?.kind === "sph" && (
        <Modal title="Daftar SPH" kicker={open.code} onClose={closeModal} wide>
          <DataTable
            rows={open.sph}
            rowKey={(s) => s.number}
            noPager
            empty="Belum ada SPH pada kontrak ini."
            head={["Nomor SPH", "Penerbit", "No. Request", "Terbit", "Actions"]}
            row={(s) => [
              <span key="n" className="mono">{s.number}</span>,
              s.penerbit,
              s.requestId,
              fmtDate(s.issuedAt),
              <div key="a" className="row-actions">
                <button
                  type="button"
                  className="icon-button act-flow"
                  aria-label={`Lihat ${s.number}`}
                  title="Lihat SPH"
                  onClick={() => setViewer({ title: s.number, kind: "pdf", downloadable: true, load: () => sphPdf(s) })}
                >
                  <BsEye aria-hidden />
                </button>
                <button
                  type="button"
                  className="icon-button act-download"
                  disabled={!!busy}
                  aria-label={`Download ${s.number}`}
                  title="Download SPH"
                  onClick={() => void downloadSphRow(s.number, () => sphPdf(s))}
                >
                  {busy === s.number ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <BsDownload aria-hidden />}
                </button>
              </div>,
            ]}
          />
        </Modal>
      )}
      {open && modal?.kind === "docs" && (
        <Modal title="Dokumentasi Proyek" kicker={open.code} onClose={closeModal} wide>
          <DataTable
            rows={open.documents}
            rowKey={(d) => d.docId}
            noPager
            empty="Belum ada dokumentasi."
            head={["File", "Diunggah oleh", "Waktu", "Actions"]}
            row={(d) => [
              <span key="f" style={{ whiteSpace: "normal", wordBreak: "break-word" }}>{d.name}</span>,
              d.uploadedBy,
              fmtDateTime(d.uploadedAt),
              <div key="a" className="row-actions">
                <button
                  type="button"
                  className="icon-button act-flow"
                  aria-label={`Lihat ${d.name}`}
                  title="Lihat file"
                  onClick={() =>
                    setViewer({
                      title: d.name,
                      kind: d.contentType === "application/pdf" ? "pdf" : d.contentType.startsWith("image/") ? "image" : "other",
                      load: async () => ({ url: d.url, fileName: d.name }),
                    })
                  }
                >
                  <BsEye aria-hidden />
                </button>
                <a className="icon-button act-download" href={`${d.url}?download=1`} aria-label={`Download ${d.name}`} title="Download file">
                  <BsDownload aria-hidden />
                </a>
                <button type="button" className="icon-button act-delete" disabled={!!busy} aria-label={`Hapus ${d.name}`} title="Hapus file" onClick={() => void remove(d.url, d.name)}>
                  <BsTrash aria-hidden />
                </button>
              </div>,
            ]}
          />
        </Modal>
      )}
      {viewer && <FileViewer file={viewer} onClose={() => setViewer(null)} />}
    </Panel>
  );
}
