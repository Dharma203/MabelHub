"use client";

import Link from "next/link";

import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
import { ToneBadge } from "@/components/ui/tone-badge";
import { fmtDate } from "@/lib/format-date";
import { PR_LABELS, activePr } from "@/lib/procurement";

import { PR_TONES } from "../shared";
import { ProjectLink, ProjectTable, StatusBadge, WorkspaceState } from "../ui";

export default function PrPage() {
  return (
    <WorkspaceState>
      {({ data, sph }) => {
        const released = new Set(sph.filter((s) => s.released).map((s) => s.number));
        const ready = data.filter((d) => d.sphNumbers.length > 0 && d.sphNumbers.every((n) => released.has(n)) && d.status !== "BATAL" && !activePr(d));
        const prs = data
          .flatMap((p) => p.prs.map((pr) => ({ ...pr, project: p })))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return (
          <>
            <Panel kicker="Pengadaan" title="Purchase Requisition">
              <p className="section-note">PR disetujui Leader. PR yang sudah disetujui dilanjutkan di <Link className="link-button" href="/mpms/surat">Surat RFQ &amp; PO</Link>.</p>
              <DataTable
                rows={prs}
                rowKey={(r) => r.prNumber}
                empty="Belum ada PR."
                head={["Nomor PR", "Proyek", "Instansi", "Barang", "Dibuat", "Status"]}
                row={(r) => [
                  <span key="n" className="mono">{r.prNumber}</span>,
                  <ProjectLink key="p" id={r.project._id} code={r.project.code} tab="pr" />,
                  r.project.instansi || "-",
                  r.items.length,
                  <span key="d">{fmtDate(r.createdAt)}<span className="cell-note">{r.createdBy}</span></span>,
                  <ToneBadge key="s" tone={PR_TONES[r.status]}>{PR_LABELS[r.status]}</ToneBadge>,
                ]}
              />
            </Panel>
            <Panel kicker="SPH Released" title="Proyek Belum Punya PR">
              <ProjectTable
                rows={ready}
                tab="pr"
                empty="Semua proyek sudah punya PR."
                head={["Barang", "Status"]}
                cells={(p) => [p.items.length, <StatusBadge key="s" status={p.status} />]}
              />
            </Panel>
          </>
        );
      }}
    </WorkspaceState>
  );
}
