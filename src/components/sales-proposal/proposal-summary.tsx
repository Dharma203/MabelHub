"use client";

import { useState } from "react";
import { FileText } from "lucide-react";

import { ContentCard } from "@/components/metronic/content-card";
import { ProposalPreview } from "@/components/sales-proposal/proposal-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { QUOTATION_COMPANIES } from "@/lib/quotation";
import { proposalTotal, toQuotationLine, type SalesProposal } from "@/lib/sales-proposal";

/** Ringkasan usulan sales (hanya baca) untuk halaman approval. */
export function ProposalSummary({ requestId, proposal }: { requestId: string; proposal: SalesProposal }) {
  const [showPreview, setShowPreview] = useState(false);
  const company = QUOTATION_COMPANIES.find((c) => c.key === proposal.perusahaan);
  const facts = [
    ["No. Surat", proposal.noSurat],
    ["Tanggal surat", fmtDate(proposal.tanggalSurat)],
    ["Sales", proposal.sales.fullName],
    ["Perusahaan penerbit", company?.name ?? proposal.perusahaan],
    ["Revisi", proposal.revisi > 0 ? `Ke-${proposal.revisi}` : "Belum pernah"],
    ["Total produk utama", formatRupiah(proposalTotal(proposal.items))],
  ];

  return (
    <ContentCard>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <h2 className="text-sm font-extrabold tracking-tight text-slate-900">Usulan Sales</h2>
        <Button type="button" variant="outline" onClick={() => setShowPreview(true)}>
          <FileText className="size-4" aria-hidden />
          Lihat PDF Usulan
        </Button>
      </div>

      <dl className="grid grid-cols-2 gap-4 px-5 py-4 sm:grid-cols-3 sm:px-6">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="mt-0.5 text-sm font-semibold text-slate-800 tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="border-t border-slate-100">
        <Table className="text-xs">
          <TableHeader>
            <TableRow>
              <TableHead className="px-5 sm:px-6">Produk</TableHead>
              <TableHead>Qty</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Penawaran</TableHead>
              <TableHead className="px-5 text-right sm:px-6">Subtotal</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {proposal.items.map((item) => {
              const line = toQuotationLine(item, proposal);
              return (
                <TableRow key={item.id}>
                  <TableCell className="min-w-56 px-5 font-semibold whitespace-normal sm:px-6">
                    <span className="me-2">{item.nama}</span>
                    {item.opsi === "alternatif" ? (
                      <Badge variant="secondary" size="sm">
                        Alternatif
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {line.qty.toLocaleString("id-ID")} {line.unit}
                  </TableCell>
                  <TableCell>{line.status}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(line.price)}</TableCell>
                  <TableCell className="px-5 text-right tabular-nums sm:px-6">{formatRupiah(line.subtotal)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {showPreview ? (
        <ProposalPreview requestId={requestId} proposal={proposal} onClose={() => setShowPreview(false)} />
      ) : null}
    </ContentCard>
  );
}
