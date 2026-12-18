"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ErrorBox } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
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

  const needle = q.trim().toLowerCase();
  const rows = sph
    .filter((s) => filter === "semua" || !s.procurementId)
    .filter((s) => !needle || [s.number, s.instansi].some((v) => v.toLowerCase().includes(needle)));

  async function process(sphNumber: string) {
    setBusy(sphNumber);
    setError("");
    try {
      const json = await api<{ data: { _id: string } }>("/api/mpms", send("POST", { sphNumber }));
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
      {error && <ErrorBox message={error} />}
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
            <button key="a" type="button" className="primary-button" disabled={!!busy} onClick={() => void process(s.number)}>
              {busy === s.number ? "Memproses…" : "Proses"}
            </button>
          ),
        ]}
      />
    </Panel>
  );
}

export default function SphReleasedPage() {
  return <WorkspaceState>{({ sph }) => <Inbox sph={sph} />}</WorkspaceState>;
}
