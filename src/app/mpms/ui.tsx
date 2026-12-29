"use client";

import Link from "next/link";
import { useState } from "react";

import { AsyncState } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { SearchBox } from "@/components/ui/search-box";
import { ToneBadge } from "@/components/ui/tone-badge";
import { NEGOTIATION_LABELS, isLowMargin, type NegotiationStatus } from "@/lib/procurement";

import { useMpms } from "./mpms-context";
import { NEGOTIATION_TONES, percent, projectHref, type Project, type Workspace } from "./shared";

export function WorkspaceState({ children }: { children: (data: Workspace) => React.ReactNode }) {
  const { data, loading, error, reload } = useMpms();
  return (
    <AsyncState loading={loading} error={error} onRetry={reload}>
      {data ? children(data) : null}
    </AsyncState>
  );
}

export const StatusBadge = ({ status }: { status: NegotiationStatus }) => (
  <ToneBadge tone={NEGOTIATION_TONES[status]}>{NEGOTIATION_LABELS[status]}</ToneBadge>
);

export function Margin({ pct, min }: { pct: number | null; min: number | null }) {
  return isLowMargin(pct, min) ? <ToneBadge tone="urgent">{percent(pct)}</ToneBadge> : <>{percent(pct)}</>;
}

export const ProjectLink = ({ id, code, tab }: { id: string; code: string; tab?: string }) => (
  <Link className="mono" href={projectHref(id, tab)}>{code}</Link>
);

/** Daftar proyek dengan pencarian; kolom setelah identitas proyek ditentukan pemanggil. */
export function ProjectTable({
  rows,
  tab,
  head,
  cells,
  empty,
}: {
  rows: Project[];
  tab: string;
  head: string[];
  cells: (p: Project) => React.ReactNode[];
  empty: string;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? rows.filter((r) => [r.code, r.judul, r.instansi, ...r.sphNumbers].some((v) => v.toLowerCase().includes(needle)))
    : rows;
  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Cari kode, nama proyek, instansi, nomor SPH" />
      <DataTable
        rows={filtered}
        rowKey={(p) => p._id}
        rowHref={(p) => projectHref(p._id, tab)}
        empty={empty}
        head={["Proyek", "Instansi / SPH", ...head]}
        row={(p) => [
          <span key="id">
            <ProjectLink id={p._id} code={p.code} tab={tab} />
            <span className="cell-note">{p.judul}</span>
          </span>,
          <span key="i">
            {p.instansi || "-"}
            <span className="cell-note">{p.sphNumbers.join(", ") || "Tanpa SPH"}</span>
          </span>,
          ...cells(p),
        ]}
      />
    </>
  );
}
