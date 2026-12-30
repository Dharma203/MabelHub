"use client";

import { useState } from "react";
import { GripVertical, ImagePlus, Loader2, Trash2, X } from "lucide-react";

import { ContentCard } from "@/components/metronic/content-card";
import { DrawerFormRow } from "@/components/metronic/drawer";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "@/components/reui/number-field";
import { SortableItemHandle } from "@/components/reui/sortable";
import { useQmsUi } from "@/components/sales-proposal/form-ui";
import { MoneyInput } from "@/components/sales-proposal/money-input";
import { SelectField, toOptions } from "@/components/sales-proposal/select-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProductPhotoThumb } from "@/components/ui/product-photo-thumb";
import { Textarea } from "@/components/ui/textarea";
import { formatRupiah } from "@/lib/format-rupiah";
import { catalogThumbUrl } from "@/lib/katalog-photos";
import { uploadProposalPhoto } from "@/lib/proposal-photo-client";
import {
  INDENT_DAYS,
  OFFER_OPTIONS,
  PROPOSAL_UOMS,
  STOCK_STATUSES,
  MAX_CATALOG_DISCOUNT,
  catalogPrice,
  maxDiscountAboveFloor,
  priceAfterDiscount,
  type CatalogInfo,
  type PriceMode,
  attachmentThumbUrl,
  extraCatalogPhoto,
  type ProposalItem,
  type StockStatus,
} from "@/lib/sales-proposal";
import { cn } from "@/lib/utils";

const CUSTOM_INDENT = "custom";
const INDENT_OPTIONS = [
  ...INDENT_DAYS.map((days) => ({ value: String(days), label: `Indent ±${days} Hari Kerja` })),
  { value: CUSTOM_INDENT, label: "Custom" },
];
// Dua kolom memakai grid 6 yang sama supaya tepi isian sejajar antar baris.
const COLUMN = "grid min-w-0 grid-cols-6 content-start gap-x-3 gap-y-4 p-4";

function Cell({ className, children }: { className: string; children: React.ReactNode }) {
  // Di ponsel tiap isian selebar penuh.
  return <div className={cn("min-w-0", className, "max-sm:col-span-6")}>{children}</div>;
}

/** Urutan isian mengikuti keranjang aplikasi lama: identitas produk di kiri, transaksi di kanan. */
export function CartItem({
  item,
  errors = {},
  index,
  catalog,
  mode,
  onChange,
  onRemove,
}: {
  item: ProposalItem;
  /** Pesan per kolom setelah "Generate Surat" ditolak. */
  errors?: Record<string, string>;
  index: number;
  catalog: CatalogInfo | undefined;
  mode: PriceMode;
  onChange: (patch: Partial<ProposalItem>) => void;
  onRemove: () => void;
}) {
  const qms = useQmsUi();
  const [imageError, setImageError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [customIndent, setCustomIndent] = useState(
    () => item.indentHari !== "" && !INDENT_DAYS.includes(item.indentHari),
  );
  // Teks mentah selama diketik, agar "2." tidak langsung dibulatkan jadi "2".
  const [discountText, setDiscountText] = useState<string | null>(null);

  // Produk manual berdiskon dari Harga Tayang yang diisi; produk katalog dari harga katalog.
  const base = item.isManual ? Number(item.hargaTayang) || 0 : catalog ? catalogPrice(catalog, mode) : 0;
  // Produk katalog: diskon tidak boleh membuat harga di bawah Harga Partner (nominal maupun persen).
  const floorCap = catalog && !item.isManual ? maxDiscountAboveFloor(base, catalog.partner) : 100;
  const maxDiscount = Math.min(floorCap, qms && !item.isManual ? MAX_CATALOG_DISCOUNT : 100);
  const capDiscount = maxDiscount < 100;
  const discount = base > 0 && item.harga > 0 ? Math.round(((base - item.harga) / base) * 10000) / 100 : 0;
  const belowFloor = catalog !== undefined && item.harga < catalog.partner;
  const name = item.nama || `produk ${index + 1}`;
  const catalogPhoto = extraCatalogPhoto(item);
  const indent = item.statusStok === "Indent";
  const indentValue = customIndent ? CUSTOM_INDENT : item.indentHari === "" ? "" : String(item.indentHari);
  const id = (field: string) => `cart-${item.id}-${field}`;

  const addImage = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const attachment = await uploadProposalPhoto(file);
      setImageError("");
      onChange({ lampiran: [...item.lampiran, attachment] });
    } catch (e) {
      setImageError(e instanceof Error ? e.message : "Gagal mengunggah gambar.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <ContentCard>
      <header className="flex items-center gap-2 border-b border-border py-2 pr-2 pl-3">
        <SortableItemHandle
          render={<button type="button" aria-label={`Geser urutan ${name}`} />}
          className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <GripVertical className="size-4" aria-hidden />
        </SortableItemHandle>
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">
          {index + 1}. {item.nama || "Produk tanpa nama"}
        </h3>
        <Button type="button" variant="ghost" size="icon" aria-label={`Hapus ${name}`} title="Hapus" onClick={onRemove}>
          <Trash2 className="size-4 text-destructive" aria-hidden />
        </Button>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x md:divide-border">
        <div className={COLUMN}>
          <Cell className="col-span-6">
            <DrawerFormRow label="Nama Produk" htmlFor={id("nama")} required error={errors.nama}>
              <Input id={id("nama")} value={item.nama} aria-invalid={!!errors.nama} onChange={(e) => onChange({ nama: e.target.value })} />
            </DrawerFormRow>
          </Cell>
          <Cell className="col-span-6">
            <DrawerFormRow label="Spesifikasi" htmlFor={id("spek")}>
              <Textarea
                id={id("spek")}
                placeholder="Spesifikasi Produk..."
                rows={5}
                value={item.spesifikasi}
                onChange={(e) => onChange({ spesifikasi: e.target.value })}
              />
            </DrawerFormRow>
          </Cell>
          <Cell className={qms ? "col-span-6" : "col-span-2"}>
            <DrawerFormRow label="TKDN+BMP" htmlFor={id("tkdn")}>
              <Input
                id={id("tkdn")}
                placeholder="30%"
                value={item.tkdn}
                onChange={(e) => onChange({ tkdn: e.target.value })}
                onBlur={() => {
                  const number = item.tkdn.replace(/[^0-9.]/g, "");
                  onChange({ tkdn: number ? `${number}%` : "" });
                }}
              />
            </DrawerFormRow>
          </Cell>
          {!qms ? (
          <Cell className="col-span-4">
            <DrawerFormRow label={qms ? "Link Produk Tayang" : "Link Produk"} htmlFor={id("link")}>
              <Input
                id={id("link")}
                type="url"
                placeholder="https://..."
                value={item.link}
                onChange={(e) => onChange({ link: e.target.value })}
              />
            </DrawerFormRow>
          </Cell>
          ) : null}
          <div className="col-span-6 flex flex-col items-start gap-2">
            {catalogPhoto ? (
              <ProductPhotoThumb
                full={catalogPhoto.url}
                thumb={catalogThumbUrl(attachmentThumbUrl(catalogPhoto.url))}
                alt={`foto katalog ${name}`}
                caption="Foto dari katalog"
              />
            ) : null}
            {item.lampiran.map((attachment, i) => (
              <div key={i} className="flex w-full items-center gap-3">
                <ProductPhotoThumb
                  full={attachment.url}
                  thumb={attachmentThumbUrl(attachment.url)}
                  alt={attachment.caption || `gambar ${i + 1} ${name}`}
                />
                <Input
                  aria-label={`Caption gambar ${i + 1} ${name}`}
                  placeholder="Caption (Opsional)"
                  value={attachment.caption}
                  onChange={(e) =>
                    onChange({
                      lampiran: item.lampiran.map((l, j) => (j === i ? { ...l, caption: e.target.value } : l)),
                    })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Hapus gambar ${i + 1} ${name}`}
                  title="Hapus gambar"
                  onClick={() => onChange({ lampiran: item.lampiran.filter((_, j) => j !== i) })}
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
            {imageError ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {imageError}
              </p>
            ) : null}
            <Button asChild variant="outline" className="focus-within:ring-2 focus-within:ring-ring" aria-disabled={uploading}>
              <label>
                {uploading ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <ImagePlus className="size-4" aria-hidden />
                )}
                {uploading ? "Mengunggah..." : "Lampirkan Gambar"}
                <input
                  type="file"
                  disabled={uploading}
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    void addImage(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </Button>
          </div>
        </div>

        <div className={cn(COLUMN, "border-t border-border md:border-t-0")}>
          <Cell className="col-span-3">
            <DrawerFormRow label="Jumlah" htmlFor={id("qty")} required error={errors.qty}>
              <NumberField
                id={id("qty")}
                size="lg"
                min={1}
                value={item.qty || null}
                onValueChange={(qty) => onChange({ qty: Math.floor(qty ?? 0) })}
              >
                <NumberFieldGroup className={cn("rounded-md bg-background", errors.qty && "*:!border-red-500")}>
                  <NumberFieldDecrement aria-label={`Kurangi jumlah ${name}`} className="rounded-s-md" />
                  <NumberFieldInput aria-invalid={!!errors.qty} />
                  <NumberFieldIncrement aria-label={`Tambah jumlah ${name}`} className="rounded-e-md" />
                </NumberFieldGroup>
              </NumberField>
            </DrawerFormRow>
          </Cell>
          <Cell className="col-span-3">
            <DrawerFormRow label="Satuan (UoM)" htmlFor={id("uom")} required error={errors.uom}>
              <SelectField
                id={id("uom")}
                placeholder="-- UoM --"
                value={item.uom}
                aria-invalid={!!errors.uom}
                onChange={(uom) => onChange({ uom })}
                options={toOptions(PROPOSAL_UOMS)}
              />
            </DrawerFormRow>
          </Cell>

          <Cell className="col-span-6">
            <DrawerFormRow label="Opsi Penawaran" htmlFor={id("opsi")}>
              <SelectField
                id={id("opsi")}
                value={item.opsi}
                onChange={(opsi) => onChange({ opsi: opsi === "alternatif" ? "alternatif" : "utama" })}
                options={OFFER_OPTIONS}
              />
            </DrawerFormRow>
          </Cell>

          <Cell className={!indent ? "col-span-6" : "col-span-2"}>
            <DrawerFormRow label="Status" htmlFor={id("status")} required error={errors.statusStok}>
              <SelectField
                id={id("status")}
                placeholder="-- Pilih Status --"
                value={item.statusStok}
                aria-invalid={!!errors.statusStok}
                onChange={(status) => {
                  setCustomIndent(false);
                  onChange({ statusStok: status as StockStatus, indentHari: "" });
                }}
                options={toOptions(STOCK_STATUSES)}
              />
            </DrawerFormRow>
          </Cell>
          {indent ? (
            <Cell className={customIndent ? "col-span-2" : "col-span-4"}>
              <DrawerFormRow label="Indent" htmlFor={id("indent")} required error={errors.indentHari}>
                <SelectField
                  id={id("indent")}
                  placeholder="-- Pilih Indent --"
                  value={indentValue}
                  aria-invalid={!!errors.indentHari}
                  onChange={(value) => {
                    setCustomIndent(value === CUSTOM_INDENT);
                    onChange({ indentHari: value === CUSTOM_INDENT ? "" : Number(value) });
                  }}
                  options={INDENT_OPTIONS}
                />
              </DrawerFormRow>
            </Cell>
          ) : null}
          {indent && customIndent ? (
            <Cell className="col-span-2">
              <DrawerFormRow label="Jml Hari" htmlFor={id("hari")} required error={errors.indentHari}>
                <Input
                  id={id("hari")}
                  type="number"
                  min={1}
                  value={item.indentHari}
                  aria-invalid={!!errors.indentHari}
                  onChange={(e) => onChange({ indentHari: e.target.value ? Number(e.target.value) : "" })}
                />
              </DrawerFormRow>
            </Cell>
          ) : null}

          <Cell className={base > 0 ? "col-span-4" : "col-span-6"}>
            <DrawerFormRow label="Harga Tayang (Rp)" htmlFor={id("tayang")}>
              <MoneyInput
                id={id("tayang")}
                placeholder="Opsional"
                value={item.hargaTayang}
                onChange={(hargaTayang) => onChange({ hargaTayang })}
              />
            </DrawerFormRow>
          </Cell>
          {base > 0 ? (
            <Cell className="col-span-2">
              <DrawerFormRow
                label={capDiscount ? `Diskon % (maks ${maxDiscount}%)` : "Diskon %"}
                htmlFor={id("diskon")}
              >
                <Input
                  id={id("diskon")}
                  type="number"
                  step="any"
                  placeholder="0"
                  value={discountText ?? (discount || "")}
                  max={capDiscount ? maxDiscount : undefined}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const value = capDiscount ? Math.min(Number(raw), maxDiscount) : Number(raw);
                    setDiscountText(capDiscount && Number(raw) > maxDiscount ? String(maxDiscount) : raw);
                    if (raw) onChange({ harga: Math.max(priceAfterDiscount(base, value), catalog && !item.isManual ? catalog.partner : 0) });
                  }}
                  onBlur={() => setDiscountText(null)}
                />
              </DrawerFormRow>
            </Cell>
          ) : null}
          <Cell className="col-span-6">
            <DrawerFormRow
              label="Harga Final (Rp)"
              htmlFor={id("harga")}
              required
              error={
                belowFloor ? `Harga tidak boleh di bawah Harga Partner (${formatRupiah(catalog.partner)}).` : errors.harga
              }
            >
              <MoneyInput
                id={id("harga")}
                value={item.harga}
                onChange={(harga) => onChange({ harga: harga || 0 })}
                aria-invalid={belowFloor || !!errors.harga}
              />
            </DrawerFormRow>
          </Cell>
        </div>
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-border bg-muted/50 px-4 py-2.5 text-sm">
        <span className="text-muted-foreground">Subtotal</span>
        <span className="font-semibold tabular-nums">{formatRupiah(item.harga * item.qty)}</span>
      </footer>
    </ContentCard>
  );
}
