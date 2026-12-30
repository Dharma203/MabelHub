"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Loader2, Plus, X } from "lucide-react";

import { useQmsUi } from "@/components/sales-proposal/form-ui";
import { MoneyInput } from "@/components/sales-proposal/money-input";
import { SelectField, toOptions } from "@/components/sales-proposal/select-field";
import { DrawerFormRow } from "@/components/metronic/drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Input } from "@/components/ui/input";
import { ProductPhotoThumb } from "@/components/ui/product-photo-thumb";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { formatRupiah } from "@/lib/format-rupiah";
import { subcategoriesForGroup, type SubCategoryMapping } from "@/lib/eproc-product-fields";
import { catalogThumbUrl, isPlaceholderPhoto } from "@/lib/katalog-photos";
import { SPECIALIST_CATEGORIES, categoryLabel } from "@/lib/roles";
import { uploadProposalPhoto } from "@/lib/proposal-photo-client";
import {
  attachmentThumbUrl,
  catalogPrice,
  emptyItem,
  priceAfterDiscount,
  toCatalogInfo,
  type PriceMode,
  type ProposalAttachment,
  type ProposalItem,
} from "@/lib/sales-proposal";

export type CatalogProduct = {
  _id: string;
  namaProduk: string;
  kategori?: string;
  spesifikasiProduk?: string;
  tkdnBmp?: number;
  hargaProduk?: number;
  hargaPartner?: number;
  linkMabel?: string;
  linkArdit?: string;
  satuanProduk?: string;
  fotoUtama?: string;
};

export function CatalogPicker({
  mode,
  onAdd,
  kategori = "",
  excludeKategori = "",
  penyedia = "",
  label = "",
}: {
  mode: PriceMode;
  onAdd: (product: CatalogProduct) => void;
  /** Batasi ke satu kategori katalog, atau keluarkan satu kategori. */
  kategori?: string;
  excludeKategori?: string;
  /** Batasi ke penyedia (bendera) tertentu. */
  penyedia?: string;
  label?: string;
}) {
  const [search, setSearch] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; items: CatalogProduct[]; error: string } | null>(null);
  const key = `${search}|${attempt}`;
  const loading = result?.key !== key;

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ search, limit: "20", sort: "nama_asc", ...(kategori ? { kategori } : {}), ...(excludeKategori ? { excludeKategori } : {}), ...(penyedia ? { penyedia } : {}) });
        const res = await fetch(`/api/katalog-produk?${params}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat katalog");
        if (!cancelled) setResult({ key, items: json.items ?? [], error: "" });
      } catch (e) {
        if (!cancelled) {
          setResult({ key, items: [], error: e instanceof Error ? e.message : "Gagal memuat katalog" });
        }
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, search, kategori, excludeKategori, penyedia]);

  return (
    <div className="flex flex-col gap-3">
      <Input
        type="search"
        aria-label={label ? `Cari ${label}` : "Cari produk katalog"}
        placeholder="Cari nama, merek, atau kategori produk"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {result?.error && !loading ? (
        <ErrorNotice message={result.error} onRetry={() => setAttempt((a) => a + 1)} />
      ) : loading ? (
        <div role="status" aria-label="Memuat katalog" className="flex flex-col gap-2">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-16 w-full" />
          ))}
        </div>
      ) : result.items.length === 0 ? (
        <EmptyState
          title="Produk tidak ditemukan"
          description="Ubah kata pencarian atau tambahkan sebagai produk manual."
        />
      ) : (
        <ul className="max-h-96 divide-y divide-border overflow-y-auto">
          {result.items.map((product) => (
            <li key={product._id} className="flex items-center justify-between gap-3 py-2.5 pr-1">
              {isPlaceholderPhoto(product.fotoUtama) ? null : (
                <ProductPhotoThumb
                  full={product.fotoUtama}
                  thumb={catalogThumbUrl(product.fotoUtama!)}
                  alt={`foto ${product.namaProduk}`}
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold">{product.namaProduk}</p>
                  {product.tkdnBmp ? (
                    <Badge variant="success" appearance="light" size="sm">
                      TKDN+BMP {product.tkdnBmp}%
                    </Badge>
                  ) : null}
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {[product.kategori, product.spesifikasiProduk].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-primary tabular-nums">
                  {formatRupiah(catalogPrice(toCatalogInfo(product), mode))}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                aria-label={`Tambah ${product.namaProduk}`}
                onClick={() => onAdd(product)}
              >
                <Plus className="size-4" aria-hidden />
                Tambah
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const EMPTY_MANUAL = { nama: "", spesifikasi: "", tkdn: "", link: "", linkEcom: "", kategori: "", subKategori: "" };

export function ManualProductForm({
  history,
  onAdd,
}: {
  /** Produk manual yang pernah diusulkan, untuk isi cepat. */
  history: ProposalItem[];
  onAdd: (item: Omit<ProposalItem, "id">) => void;
}) {
  const [fields, setFields] = useState(EMPTY_MANUAL);
  const [harga, setHarga] = useState<number | "">("");
  const [diskon, setDiskon] = useState("");
  const [hargaTayang, setHargaTayang] = useState<number | "">("");
  const [image, setImage] = useState<ProposalAttachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState("");
  const [error, setError] = useState("");
  // SPH Mandiri (QMS) juga mencatat kategori, sub-kategori, dan link e-commerce.
  const qms = useQmsUi();
  const [mappings, setMappings] = useState<SubCategoryMapping[]>([]);
  useEffect(() => {
    if (!qms) return;
    fetch("/api/category-mappings/options", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => setMappings(json?.data ?? []))
      .catch(() => setError("Gagal memuat sub-kategori."));
  }, [qms]);
  const categories = [...new Set<string>([...SPECIALIST_CATEGORIES, ...mappings.map((m) => m.group)])];
  // Yang disimpan label kategori, sama seperti di katalog.
  const group = categories.find((c) => categoryLabel(c) === fields.kategori) ?? "";

  const pickImage = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      setImage(await uploadProposalPhoto(file));
      setImageError("");
    } catch (e) {
      setImageError(e instanceof Error ? e.message : "Gagal mengunggah gambar.");
    } finally {
      setUploading(false);
    }
  };

  const setName = (nama: string) => {
    const match = history.find((h) => h.nama.toLowerCase() === nama.toLowerCase());
    if (!match) return setFields((f) => ({ ...f, nama }));
    setFields({
      nama: match.nama,
      spesifikasi: match.spesifikasi,
      tkdn: match.tkdn,
      link: match.link,
      linkEcom: match.linkEcom ?? "",
      kategori: match.kategori ?? "",
      subKategori: match.subKategori ?? "",
    });
    setHarga(match.harga);
    setHargaTayang(match.hargaTayang);
  };

  const [showErrors, setShowErrors] = useState(false);
  // Dihitung tiap render: pesan hilang sendiri begitu kolomnya diisi.
  const percentNow = Number(diskon) || 0;
  const finalNow = qms ? priceAfterDiscount(Number(hargaTayang) || 0, percentNow) : harga;
  const errors = showErrors
    ? {
        nama: fields.nama.trim() ? undefined : "Nama produk wajib diisi.",
        tayang: qms && !(Number(hargaTayang) > 0) ? "Harga Tayang wajib diisi." : undefined,
        harga: !qms && !harga ? "Harga final wajib diisi." : undefined,
        diskon: percentNow < 0 || percentNow >= 100 ? "Diskon harus di antara 0 dan 100%." : undefined,
      }
    : {};

  const submit = () => {
    if (!fields.nama.trim() || !finalNow || percentNow < 0 || percentNow >= 100) {
      setShowErrors(true);
      return;
    }
    // id kosong diganti oleh halaman saat masuk keranjang.
    onAdd({
      ...emptyItem(""),
      ...fields,
      nama: fields.nama.trim(),
      harga: finalNow as number,
      hargaTayang,
      lampiran: image ? [image] : [],
    });
    setFields(EMPTY_MANUAL);
    setHarga("");
    setDiskon("");
    setHargaTayang("");
    setImage(null);
    setImageError("");
    setShowErrors(false);
  };

  const tkdnField = (
    <DrawerFormRow label="TKDN+BMP (Opsional)" htmlFor="manual-tkdn">
      <Input
        id="manual-tkdn"
        placeholder="Contoh: 40.50%"
        value={fields.tkdn}
        onChange={(e) => setFields((f) => ({ ...f, tkdn: e.target.value }))}
        className="rounded-xl"
      />
    </DrawerFormRow>
  );

  const imageField = (
    <div className={qms ? undefined : "sm:col-span-2"}>
      <DrawerFormRow
        label="Gambar Produk (Opsional)"
        htmlFor="manual-gambar"
        error={imageError || undefined}
      >
        <div className="flex flex-wrap items-center gap-3">
          {image ? (
            <>
              <ProductPhotoThumb
                full={image.url}
                thumb={attachmentThumbUrl(image.url)}
                alt="Pratinjau gambar produk"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Hapus gambar produk"
                title="Hapus gambar"
                onClick={() => setImage(null)}
              >
                <X className="size-4" aria-hidden />
              </Button>
            </>
          ) : null}
          <Button asChild variant="outline" className={qms ? "flex-1 focus-within:ring-2 focus-within:ring-ring rounded-xl" : "focus-within:ring-2 focus-within:ring-ring rounded-xl"} aria-disabled={uploading}>
            <label>
              {uploading ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <ImagePlus className="size-4" aria-hidden />
              )}
              {uploading ? "Mengunggah..." : image ? "Ganti Gambar" : "Pilih Gambar"}
              <input
                id="manual-gambar"
                disabled={uploading}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  void pickImage(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </Button>
        </div>
      </DrawerFormRow>
    </div>
  );

  return (
    <div className={qms ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)]" : "grid grid-cols-1 gap-4 sm:grid-cols-2"}>
      <div className={qms ? "sm:col-span-2 lg:col-span-3" : "sm:col-span-2"}>
        <DrawerFormRow label="Merek / Nama Produk" htmlFor="manual-nama" required error={errors.nama}>
          <Input
            id="manual-nama"
            list="manual-product-history"
            value={fields.nama}
            aria-invalid={!!errors.nama}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: Videotron P2.5 Indoor"
            className="rounded-xl"
          />
          <datalist id="manual-product-history">
            {history.map((h) => (
              <option key={h.nama} value={h.nama} />
            ))}
          </datalist>
        </DrawerFormRow>
      </div>
      {qms ? (
        <>
          <DrawerFormRow label="Kategori" htmlFor="manual-kategori">
            <SelectField
              id="manual-kategori"
              placeholder="Pilih kategori"
              value={fields.kategori}
              onChange={(kategori) => setFields((f) => ({ ...f, kategori, subKategori: "" }))}
              options={toOptions(categories.map(categoryLabel))}
              className="rounded-xl"
            />
          </DrawerFormRow>
          <DrawerFormRow label="Sub Kategori" htmlFor="manual-sub">
            <SelectField
              id="manual-sub"
              placeholder={group ? "Pilih sub kategori" : "Pilih kategori dahulu"}
              disabled={!group}
              value={fields.subKategori}
              onChange={(subKategori) => setFields((f) => ({ ...f, subKategori }))}
              options={toOptions(subcategoriesForGroup(mappings, group))}
              className="rounded-xl"
            />
          </DrawerFormRow>
        </>
      ) : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-3">
        <div className="min-w-0 sm:flex-1">
          <DrawerFormRow label="Harga Tayang (Rp)" htmlFor="manual-tayang" required={qms} error={errors.tayang}>
            <MoneyInput
              id="manual-tayang"
              value={hargaTayang}
              aria-invalid={!!errors.tayang}
              onChange={setHargaTayang}
              placeholder={qms ? "Contoh: 15.000.000" : "Opsional (Harga Awal)"}
              className="rounded-xl"
            />
          </DrawerFormRow>
          {qms && Number(hargaTayang) > 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Harga setelah diskon: {formatRupiah(priceAfterDiscount(Number(hargaTayang), Number(diskon) || 0))}
            </p>
          ) : null}
        </div>
        {qms ? (
          <div className="sm:w-56 sm:shrink-0">
            <DrawerFormRow label="Diskon %" htmlFor="manual-diskon" error={errors.diskon}>
              <Input
                id="manual-diskon"
                type="number"
                step="any"
                min={0}
                placeholder="0"
                value={diskon}
                aria-invalid={!!errors.diskon}
                onChange={(e) => setDiskon(e.target.value)}
                className="rounded-xl"
              />
            </DrawerFormRow>
          </div>
        ) : null}
      </div>
      {!qms ? (
        <DrawerFormRow label="Harga Final (Rp)" htmlFor="manual-harga" required error={errors.harga}>
          <MoneyInput id="manual-harga" aria-invalid={!!errors.harga} value={harga} onChange={setHarga} placeholder="Contoh: 15.000.000" />
        </DrawerFormRow>
      ) : null}
      <div className={qms ? "sm:col-span-2 lg:col-span-3" : "sm:col-span-2"}>
        <DrawerFormRow label="Spesifikasi" htmlFor="manual-spek">
          <Textarea
            id="manual-spek"
            rows={3}
            placeholder="Tulis spesifikasi lengkap di sini..."
            value={fields.spesifikasi}
            onChange={(e) => setFields((f) => ({ ...f, spesifikasi: e.target.value }))}
            className="rounded-xl"
          />
        </DrawerFormRow>
      </div>
      {qms ? null : tkdnField}
      <DrawerFormRow label={qms ? "Link Produk Tayang (Opsional)" : "Link Produk (Opsional)"} htmlFor="manual-link">
        <Input
          id="manual-link"
          type="url"
          value={fields.link}
          onChange={(e) => setFields((f) => ({ ...f, link: e.target.value }))}
          placeholder="https://..."
          className="rounded-xl"
        />
      </DrawerFormRow>
      {qms ? (
        <DrawerFormRow label="Link Ecommerce (Opsional)" htmlFor="manual-ecom">
          <Input
            id="manual-ecom"
            type="url"
            value={fields.linkEcom}
            onChange={(e) => setFields((f) => ({ ...f, linkEcom: e.target.value }))}
            placeholder="https://..."
            className="rounded-xl"
          />
        </DrawerFormRow>
      ) : null}
      {qms ? (
        // TKDN berbagi kolom ketiga dengan Gambar, sejajar dengan Harga Tayang dan Diskon.
        <div className="flex flex-col gap-4 lg:flex-row lg:gap-3">
          <div className="min-w-0 flex-1">{tkdnField}</div>
          <div className="lg:w-56 lg:shrink-0">{imageField}</div>
        </div>
      ) : (
        imageField
      )}
      {error ? <ErrorNotice message={error} className={qms ? "sm:col-span-2 lg:col-span-3" : "sm:col-span-2"} /> : null}
      <Button type="button" variant="outline" onClick={submit} disabled={uploading} className={qms ? "rounded-xl sm:col-span-2 lg:col-span-3" : "sm:col-span-2"}>
        <Plus className="size-4" aria-hidden />
        Tambah ke Keranjang
      </Button>
    </div>
  );
}
