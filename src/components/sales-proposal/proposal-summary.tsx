"use client";

import { useState } from "react";
import { FileText, Loader2, Pencil, Save } from "lucide-react";

import { ContentCard } from "@/components/metronic/content-card";
import { MoneyInput } from "@/components/sales-proposal/money-input";
import { ProposalPreview } from "@/components/sales-proposal/proposal-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/components/ui/error-notice";
import { ProductPhotoThumb } from "@/components/ui/product-photo-thumb";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { QUOTATION_COMPANIES } from "@/lib/quotation";
import { attachmentThumbUrl, proposalTotal, toQuotationLine, type SalesProposal } from "@/lib/sales-proposal";

/**
 * Ringkasan usulan sales. Hanya baca, kecuali `onSaved` diberikan (halaman
 * approval): harga penawaran tiap barang bisa diubah lewat tombol Ubah.
 */
export function ProposalSummary({
  requestId,
  proposal,
  onSaved,
}: {
  requestId: string;
  proposal: SalesProposal;
  onSaved?: (proposal: SalesProposal) => void;
}) {
  const [showPreview, setShowPreview] = useState(false);
  // null = mode baca. Hanya harga yang diketik; barang tanpa entri memakai harga tersimpan.
  const [draft, setDraft] = useState<Record<string, number | ""> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const items = proposal.items.map((it) => (draft && it.id in draft ? { ...it, harga: Number(draft[it.id]) } : it));
  const offers = items
    .filter((it, i) => it.harga !== proposal.items[i].harga)
    .map((it) => ({ id: it.id, harga: it.harga }));

  const company = QUOTATION_COMPANIES.find((c) => c.key === proposal.perusahaan);
  const facts = [
    ["No. Surat", proposal.noSurat],
    ["Tanggal surat", fmtDate(proposal.tanggalSurat)],
    ["Sales", proposal.sales.fullName],
    ["Perusahaan penerbit", company?.name ?? proposal.perusahaan],
    ["Revisi", proposal.revisi > 0 ? `Ke-${proposal.revisi}` : "Belum pernah"],
    ["Total produk utama", formatRupiah(proposalTotal(items))],
  ];

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(requestId)}/approval`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offers }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { usulanSales: SalesProposal };
        error?: string;
      };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan penawaran");
      setDraft(null);
      onSaved?.(json.data.usulanSales);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan penawaran");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ContentCard>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <h2 className="text-sm font-extrabold tracking-tight text-slate-900">Usulan Sales</h2>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowPreview(true)}
            disabled={offers.length > 0}
            title={offers.length > 0 ? "Simpan penawaran dahulu" : undefined}
          >
            <FileText className="size-4" aria-hidden />
            Lihat PDF Usulan
          </Button>
          {!onSaved ? null : draft === null ? (
            <Button type="button" onClick={() => setDraft({})}>
              <Pencil className="size-4" aria-hidden />
              Ubah penawaran
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setDraft(null);
                  setError("");
                }}
              >
                Batal
              </Button>
              <Button type="button" onClick={() => void save()} disabled={saving || offers.length === 0}>
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
                Simpan penawaran
              </Button>
            </>
          )}
        </div>
      </div>

      {error ? <ErrorNotice className="mx-5 mt-4 sm:mx-6" message={error} /> : null}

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
            {items.map((item) => {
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
                    {item.lampiran.length > 0 || item.foto ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {[...(item.foto ? [item.foto] : []), ...item.lampiran].map((image, i) => (
                          <ProductPhotoThumb
                            key={i}
                            full={image.url}
                            thumb={attachmentThumbUrl(image.url)}
                            alt={image.caption || `gambar ${item.nama} ${i + 1}`}
                          />
                        ))}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {line.qty.toLocaleString("id-ID")} {line.unit}
                  </TableCell>
                  <TableCell>{line.status}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {draft ? (
                      <MoneyInput
                        className="ms-auto w-40 text-right"
                        aria-label={`Harga penawaran ${item.nama}`}
                        value={item.harga || ""}
                        disabled={saving}
                        onChange={(harga) => setDraft((d) => ({ ...d, [item.id]: harga }))}
                      />
                    ) : (
                      formatRupiah(line.price)
                    )}
                  </TableCell>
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
