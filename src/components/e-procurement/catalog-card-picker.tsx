"use client";

import { NoPhoto } from "@/components/ui/no-photo";
import { useEffect, useState } from "react";

import { EmptyRow, Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";
import { catalogThumbUrl, isPlaceholderPhoto } from "@/lib/katalog-photos";
import { CATALOG_LAINNYA_LABEL, CATALOG_MAIN_LABEL, categoryKeyOfCatalogLabel, categoryLabel } from "@/lib/roles";
import { subcategoriesForGroup, type SubCategoryMapping } from "@/lib/eproc-product-fields";
import { idr } from "@/lib/qms-tasks";

export type PickerProduct = {
  _id: string;
  namaProduk?: string;
  kategori?: string;
  subKategori?: string;
  merek?: string;
  spesifikasiProduk?: string;
  hargaProduk?: number;
  fotoUtama?: string;
  linkArdit?: string;
  linkMabel?: string;
};

const PAGE_SIZE = 12;

/** Pilihan Main Product / Lainnya sudah berupa label katalog; kategori lain dari kunci. */
const labelOf = (choice: string) => (categoryKeyOfCatalogLabel(choice) ? choice : categoryLabel(choice));

/** Kartu katalog untuk mengisi Daftar Produk: klik kartu = produk masuk, klik lagi = qty bertambah. */
export function CatalogCardPicker({
  onPick,
  counts,
  categories,
  mappings,
  penyedia,
}: {
  onPick: (product: PickerProduct) => void;
  /** Jumlah per produk yang sudah masuk daftar. */
  counts: Record<string, number>;
  categories: readonly string[];
  mappings: readonly SubCategoryMapping[];
  /** Hanya produk dari penyedia (bendera) ini; kosong = belum ada produk ditampilkan. */
  penyedia: string;
}) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [kategori, setKategori] = useState("");
  const [subKategori, setSubKategori] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PickerProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(q);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!penyedia) return;
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ limit: String(PAGE_SIZE), page: String(page), search: term, sort: "nama_asc" });
        if (penyedia) params.set("penyedia", penyedia);
        if (kategori) params.set("kategori", labelOf(kategori));
        if (subKategori) params.set("subKategori", subKategori);
        const res = await fetch(`/api/katalog-produk?${params}`, { cache: "no-store", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { items?: PickerProduct[]; total?: number; error?: string };
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat katalog");
        const items = json.items ?? [];
        setRows((prev) => (page === 1 ? items : [...prev, ...items]));
        setTotal(json.total ?? 0);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat katalog");
      } finally {
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [term, page, kategori, subKategori, penyedia]);

  const shown = penyedia ? rows : [];
  const subOptions = kategori ? subcategoriesForGroup(mappings, categoryKeyOfCatalogLabel(kategori) ?? kategori) : [];
  const categoryChoices = categories.flatMap((c) =>
    c === "MAIN_PRODUCT_DAN_LAINNYA" ? [CATALOG_MAIN_LABEL, CATALOG_LAINNYA_LABEL] : [c],
  );

  return (
    <Panel
      kicker="Dari katalog"
      title="Pilih Produk"
      actions={
        <div className="table-tools catalog-picker-filters">
          <label className="filter-field"><span>Kategori</span>
            <select value={kategori} onChange={(e) => { setKategori(e.target.value); setSubKategori(""); setPage(1); }}>
              <option value="">Semua Kategori</option>
              {categoryChoices.map((c) => <option key={c} value={c}>{labelOf(c)}</option>)}
            </select>
          </label>
          <label className="filter-field"><span>Sub Kategori</span>
            <select value={subKategori} disabled={!kategori} onChange={(e) => { setSubKategori(e.target.value); setPage(1); }}>
              <option value="">{kategori ? "Semua Sub Kategori" : "Pilih kategori dahulu"}</option>
              {subOptions.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <div className="filter-field"><span>Cari</span><SearchBox bare value={q} onChange={setQ} label="Cari produk katalog" placeholder="Cari nama, merek, kategori" /></div>
        </div>
      }
    >
      <>
        {error && <div className="error-box" role="alert" style={{ margin: 16 }}>{error}</div>}
        {!penyedia ? (
          <EmptyRow text="Pilih Bendera terlebih dahulu." />
        ) : (
          !error && !loading && rows.length === 0 && <EmptyRow text="Produk tidak ditemukan." />
        )}
        <div className="product-grid">
          {shown.map((p) => {
            const img = p.fotoUtama && !isPlaceholderPhoto(p.fotoUtama) ? catalogThumbUrl(p.fotoUtama) : "";
            const n = counts[p._id] ?? 0;
            return (
              <button key={p._id} type="button" className="product-card" onClick={() => onPick(p)} aria-label={`Tambah ${p.namaProduk ?? "produk"}`}>
                <div className="product-card-img">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {img ? <img src={img} alt="" loading="lazy" /> : <NoPhoto />}
                  {n > 0 && <span className="badge completed product-card-flag">Dipilih ×{n}</span>}
                </div>
                <div className="product-card-body">
                  <small>{p.kategori ?? "-"}{p.merek && p.merek !== "Tanpa Merek" ? ` · ${p.merek}` : ""}</small>
                  <strong>{p.namaProduk ?? "-"}</strong>
                  <span className="product-card-price">{idr(p.hargaProduk)}</span>
                </div>
              </button>
            );
          })}
        </div>
        {penyedia && loading && <div className="loading">Memuat data…</div>}
        {penyedia && !loading && rows.length < total && (
          <div style={{ textAlign: "center", padding: "0 20px 20px" }}>
            <button type="button" className="secondary-button" onClick={() => setPage((x) => x + 1)}>
              Muat lebih banyak ({rows.length}/{total})
            </button>
          </div>
        )}
      </>
    </Panel>
  );
}
