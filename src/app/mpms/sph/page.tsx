"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ErrorBox } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";
import { ToneBadge } from "@/components/ui/tone-badge";
import { ViewSwitch } from "@/components/ui/view-switch";
import { fmtDate } from "@/lib/format-date";

import { api, projectHref, send, type SphRow } from "../shared";
import { WorkspaceState } from "../ui";

type Filter = "baru" | "semua";

function Inbox({ sph }: { sph: SphRow[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("baru");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState<SphRow | null>(null);
  const [nama, setNama] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  const needle = q.trim().toLowerCase();
  const rows = sph
    .filter((s) => filter === "semua" || !s.procurementId)
    .filter((s) => !needle || [s.number, s.instansi].some((v) => v.toLowerCase().includes(needle)));

  const companions = creating ? sph.filter((s) => s.released && !s.procurementId && s.group === creating.group) : [];

  async function process(first: string) {
    if (busy || !nama.trim() || !picked.length) return;
    setBusy(first);
    setError("");
    try {
      const json = await api<{ data: { _id: string } }>("/api/mpms", send("POST", { sphNumbers: picked, nama }));
      router.push(projectHref(json.data._id));
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  }

  return (
    <Panel
      kicker="Inbox"
      title="SPH"
      actions={
        <ViewSwitch
          label="Tampilkan SPH"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "baru", label: "Belum diproses" },
            { value: "semua", label: "Semua" },
          ]}
        />
      }
    >
      {error && !creating && <ErrorBox message={error} />}
      <SearchBox value={q} onChange={setQ} placeholder="Cari nomor SPH, instansi" />
      <DataTable
        rows={rows}
        rowKey={(s) => s.number}
        empty="Tidak ada SPH."
        head={["Nomor SPH", "Instansi", "Dirilis", "Status", "Aksi"]}
        row={(s) => [
          <span key="n" className="mono">{s.number}</span>,
          s.instansi,
          fmtDate(s.issuedAt),
          <ToneBadge key="s" tone={s.procurementId ? "completed" : s.released ? "todo" : "pending"}>
            {s.procurementId ? "Diproses" : s.released ? "Belum diproses" : "Menunggu persetujuan Leader"}
          </ToneBadge>,
          s.procurementId ? (
            <Link key="a" className="secondary-button" href={projectHref(s.procurementId)}>Buka</Link>
          ) : !s.released ? (
            "-"
          ) : (
            <button key="a" type="button" className="primary-button" onClick={() => { setCreating(s); setNama(""); setPicked([s.number]); setError(""); }}>
              Proses
            </button>
          ),
        ]}
      />
      {creating && (
        <Modal title="Buat proyek" kicker={creating.instansi} onClose={() => setCreating(null)} busy={!!busy}>
          <form onSubmit={(e) => { e.preventDefault(); void process(creating.number); }}>
            {error && <ErrorBox message={error} />}
            <div className="form-grid">
              <div className="field wide">
                <label htmlFor="p-nama">Nama proyek</label>
                <input id="p-nama" value={nama} maxLength={200} required onChange={(e) => setNama(e.target.value)} />
              </div>
              <fieldset className="field wide check-list">
                <legend>SPH dalam proyek ({picked.length} dipilih)</legend>
                {companions.map((s) => (
                  <label key={s.number}>
                    <input
                      type="checkbox"
                      checked={picked.includes(s.number)}
                      onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.number] : p.filter((n) => n !== s.number)))}
                    />
                    <span className="mono">{s.number}</span>
                    <span className="cell-note">{fmtDate(s.issuedAt)}</span>
                  </label>
                ))}
              </fieldset>
            </div>
            <p className="section-note">Yang bisa digabung: SPH Released dari perusahaan, instansi, dan sales yang sama.</p>
            <div className="form-actions">
              <button type="button" className="secondary-button" disabled={!!busy} onClick={() => setCreating(null)}>Batal</button>
              <button type="submit" className="primary-button" disabled={!!busy || !nama.trim() || !picked.length}>{busy ? "Memproses…" : "Buat proyek"}</button>
            </div>
          </form>
        </Modal>
      )}
    </Panel>
  );
}

export default function SphReleasedPage() {
  return <WorkspaceState>{({ sph }) => <Inbox sph={sph} />}</WorkspaceState>;
}
