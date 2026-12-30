"use client";

import { useState } from "react";
import { FileText, Loader2, Pencil, Save } from "lucide-react";

import { ContentCard } from "@/components/metronic/content-card";
import { MoneyInput } from "@/components/sales-proposal/money-input";
import { ProposalPreview } from "@/components/sales-proposal/proposal-preview";
import { SelectField } from "@/components/sales-proposal/select-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/components/ui/error-notice";
import { ProductPhotoThumb } from "@/components/ui/product-photo-thumb";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { QUOTATION_COMPANIES } from "@/lib/quotation";
import {
  PRICE_MODES,
  parsePriceMode,
  STOCK_STATUSES,
  attachmentThumbUrl, extraCatalogPhoto,
  proposalTotal,
  toQuotationLine,
  type PriceMode,
  type SalesProposal,
  type StockStatus,
} from "@/lib/sales-proposal";

const STOCK_OPTIONS = STOCK_STATUSES.map((value) => ({ value, label: value }));
const YES_NO = [
  { value: "ya", label: "Ya" },
  { value: "tidak", label: "Tidak" },
];
const SETTING_TOGGLES = [
  ["showTkdn", "Tampilkan TKDN+BMP"],
  ["showLink", "Tampilkan Link Produk"],
  ["showHargaTayang", "Tampilkan Harga Tayang"],
] as const;

type Settings = Pick<SalesProposal, "modeHarga" | "showTkdn" | "showLink" | "showHargaTayang">;
type Stock = { statusStok: StockStatus | ""; indentHari: number | "" };
/** Perubahan yang belum disimpan; null = mode baca. Barang tanpa entri memakai nilai tersimpan. */
type Edit = { harga: Record<string, number | "">; stat: Record<string, Stock> };

/**
 * Ringkasan usulan sales. Hanya baca, kecuali `onSaved` diberikan (halaman
 * approval): harga, status barang, mode harga, dan opsi tampilan bisa diubah lewat tombol Ubah.
 */
export function ProposalSummary({
  title = "Usulan Sales",
  requestId,
  proposal,
  onSaved,
  hidePreview = false,
}: {
  title?: string;
  requestId: string;
  proposal: SalesProposal;
  onSaved?: (proposal: SalesProposal) => void;
  /** Tombol PDF dipindah ke header halaman pemanggil. */
  hidePreview?: boolean;
}) {
  const [showPreview, setShowPreview] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [settings, setSettings] = useState<Settings>(proposal);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const items = proposal.items.map((it) => {
    const stat = edit?.stat[it.id];
    return {
      ...it,
      ...(edit && it.id in edit.harga ? { harga: Number(edit.harga[it.id]) } : {}),
      ...(stat ? { statusStok: stat.statusStok, indentHari: stat.indentHari } : {}),
    };
  });
  const view = edit ? { ...proposal, ...settings } : proposal;
  const offers = items
    .filter((it, i) => it.harga !== proposal.items[i].harga)
    .map((it) => ({ id: it.id, harga: it.harga }));
  const statuses = items
    .filter((it, i) => it.statusStok !== proposal.items[i].statusStok || it.indentHari !== proposal.items[i].indentHari)
    .map((it) => ({ id: it.id, statusStok: it.statusStok, indentHari: it.indentHari }));
  const changedSettings = (Object.keys(settings) as (keyof Settings)[]).some((k) => settings[k] !== proposal[k]);
  const dirty = offers.length > 0 || statuses.length > 0 || changedSettings;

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
        body: JSON.stringify({ offers, statuses, settings: changedSettings ? settings : {} }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { usulanSales: SalesProposal };
        error?: string;
      };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan perubahan");
      setEdit(null);
      onSaved?.(json.data.usulanSales);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan perubahan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ContentCard>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <h2 className="text-sm font-extrabold tracking-tight text-slate-900">{title}</h2>
        <div className="flex flex-wrap gap-2">
          {hidePreview ? null : <Button
            type="button"
            variant="outline"
            onClick={() => setShowPreview(true)}
            disabled={dirty}
            title={dirty ? "Simpan perubahan dahulu" : undefined}
          >
            <FileText className="size-4" aria-hidden />
            Lihat PDF Usulan
          </Button>}
          {!onSaved ? null : edit === null ? (
            <Button
              type="button"
              onClick={() => {
                setSettings(proposal);
                setEdit({ harga: {}, stat: {} });
              }}
            >
              <Pencil className="size-4" aria-hidden />
              Ubah usulan
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setEdit(null);
                  setError("");
                }}
              >
                Batal
              </Button>
              <Button type="button" onClick={() => void save()} disabled={saving || !dirty}>
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
                Simpan perubahan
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

      <div className="grid gap-4 border-t border-slate-100 px-5 py-4 sm:grid-cols-4 sm:px-6">
        <div>
          <p className="text-xs text-slate-500">Mode Harga</p>
          {edit ? (
            <SelectField
              className="mt-1"
              aria-label="Mode harga"
              value={settings.modeHarga}
              disabled={saving}
              onChange={(v) => setSettings((st) => ({ ...st, modeHarga: parsePriceMode(v) satisfies PriceMode }))}
              options={PRICE_MODES}
            />
          ) : (
            <p className="mt-0.5 text-sm font-semibold text-slate-800">{PRICE_MODES.find((m) => m.value === view.modeHarga)?.label}</p>
          )}
        </div>
        {SETTING_TOGGLES.map(([key, label]) => (
          <div key={key}>
            <p className="text-xs text-slate-500">{label}</p>
            {edit ? (
              <SelectField
                className="mt-1"
                aria-label={label}
                value={settings[key] ? "ya" : "tidak"}
                disabled={saving}
                onChange={(v) => setSettings((st) => ({ ...st, [key]: v === "ya" }))}
                options={YES_NO}
              />
            ) : (
              <p className="mt-0.5 text-sm font-semibold text-slate-800">{view[key] ? "Ya" : "Tidak"}</p>
            )}
          </div>
        ))}
      </div>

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
              const line = toQuotationLine(item, view);
              return (
                <TableRow key={item.id}>
                  <TableCell className="min-w-56 px-5 font-semibold whitespace-normal sm:px-6">
                    <span className="me-2">{item.nama}</span>
                    {item.opsi === "alternatif" ? (
                      <Badge variant="secondary" size="sm">
                        Alternatif
                      </Badge>
                    ) : null}
                    {item.lampiran.length > 0 || extraCatalogPhoto(item) ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {[extraCatalogPhoto(item), ...item.lampiran].filter((image) => !!image).map((image, i) => (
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
                  <TableCell className="min-w-40 whitespace-normal">
                    {edit ? (
                      <div className="flex flex-col gap-1">
                        <SelectField
                          aria-label={`Status ${item.nama}`}
                          value={item.statusStok}
                          disabled={saving}
                          onChange={(v) =>
                            setEdit((e) => e && { ...e, stat: { ...e.stat, [item.id]: { statusStok: v as StockStatus, indentHari: "" } } })
                          }
                          options={STOCK_OPTIONS}
                        />
                        {item.statusStok === "Indent" ? (
                          <input
                            type="number"
                            min={1}
                            aria-label={`Lama indent ${item.nama} (hari kerja)`}
                            placeholder="Hari kerja"
                            className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                            value={item.indentHari}
                            disabled={saving}
                            onChange={(e) =>
                              setEdit((st) => st && { ...st, stat: { ...st.stat, [item.id]: { statusStok: "Indent", indentHari: e.target.value === "" ? "" : Number(e.target.value) } } })
                            }
                          />
                        ) : null}
                      </div>
                    ) : (
                      line.status
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {edit ? (
                      <MoneyInput
                        className="ms-auto w-40 text-right"
                        aria-label={`Harga penawaran ${item.nama}`}
                        value={item.harga || ""}
                        disabled={saving}
                        onChange={(harga) => setEdit((e) => e && { ...e, harga: { ...e.harga, [item.id]: harga } })}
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
