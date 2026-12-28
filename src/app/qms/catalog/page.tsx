"use client";

import { NoPhoto } from "@/components/ui/no-photo";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useIsMobile } from "@/hooks/use-is-mobile";
import { catalogThumbUrl, isPlaceholderPhoto } from "@/lib/katalog-photos";
import { PRODUCT_SPEC_REGISTRY } from "@/lib/katalog-specs";
import { idr } from "@/lib/qms-tasks";

import { Pager } from "@/components/ui/data-table";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";

type Product = {
  _id: string;
  namaProduk?: string;
  kategori?: string;
  merek?: string;
  hargaProduk?: number;
  statusDraf?: boolean;
  fotoUtama?: string;
  tkdnBmp?: number;
  namaPenyedia?: string;
  hargaUpdatedAt?: string;
  createdAt?: string;
};

// Kelipatan jumlah kolom grid (2, 3, 4, 6) supaya baris terakhir selain halaman terakhir selalu penuh.
const PAGE_SIZE = 24;
/** 3 baris × 2 kartu. */
const MOBILE_PAGE_SIZE = 6;

const dateId = (iso?: string) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "-";
};

export default function CatalogPage() {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [kategori, setKategori] = useState("");
  const [merek, setMerek] = useState("");
  const [sort, setSort] = useState("paling_sesuai");
  const [brands, setBrands] = useState<string[]>([]);
  const [rows, setRows] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = useIsMobile() ? MOBILE_PAGE_SIZE : PAGE_SIZE;
  // Ukuran halaman berubah (mis. layar diputar): kembali ke halaman 1.
  const [pagedSize, setPagedSize] = useState(pageSize);
  if (pagedSize !== pageSize) {
    setPagedSize(pageSize);
    setPage(1);
  }
  const [totalPages, setTotalPages] = useState(1);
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
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ status: "all", limit: String(pageSize), page: String(page), search: term, sort });
        if (kategori) params.set("kategori", kategori);
        if (merek) params.set("merek", merek);
        const res = await fetch(`/api/katalog-produk?${params}`, { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { items?: Product[]; total?: number; totalPages?: number; availableBrands?: string[]; error?: string };
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat katalog");
        setRows(json.items ?? []);
        setTotal(json.total ?? 0);
        setTotalPages(json.totalPages ?? 1);
        if (Array.isArray(json.availableBrands)) setBrands(json.availableBrands);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat katalog");
      } finally {
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [term, page, kategori, merek, sort, pageSize]);

  const pick = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    set(e.target.value);
    setPage(1);
  };

  return (
    <Panel
      kicker="Master data produk"
      title={`Product Catalog (${total})`}
      actions={
        <div className="table-tools">
          <label className="filter-field"><span>Kategori</span>
          <select value={kategori} onChange={pick(setKategori)}>
            <option value="">Semua Kategori</option>
            {PRODUCT_SPEC_REGISTRY.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
          </label>
          <label className="filter-field"><span>Merek</span>
          <select value={merek} onChange={pick(setMerek)}>
            <option value="">Semua Merek</option>
            {brands.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          </label>
          <label className="filter-field"><span>Urutkan</span>
          <select value={sort} onChange={pick(setSort)}>
            <option value="paling_sesuai">Paling Sesuai</option>
            <option value="harga_asc">Harga Terendah</option>
            <option value="harga_desc">Harga Tertinggi</option>
            <option value="terbaru">Terbaru</option>
            <option value="tkdn_desc">TKDN Tertinggi</option>
          </select>
          </label>
          <div className="filter-field"><span>Cari</span><SearchBox bare value={q} onChange={setQ} label="Cari produk" placeholder="Cari nama, merek, kategori" /></div>
        </div>
      }
    >
      {error && <div className="error-box" role="alert" style={{ margin: 16 }}>{error}</div>}
      {loading ? (
        <div className="loading">Memuat data…</div>
      ) : rows.length === 0 ? (
        <EmptyRow text="Produk tidak ditemukan." />
      ) : (
        <div className="product-grid">
          {rows.map((p) => {
            const img = p.fotoUtama && !isPlaceholderPhoto(p.fotoUtama) ? catalogThumbUrl(p.fotoUtama) : "";
            return (
              <Link key={p._id} href={`/qms/catalog/${p._id}`} className="product-card">
                <div className="product-card-img">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {img ? <img src={img} alt={p.namaProduk ?? "Produk"} loading="lazy" /> : <NoPhoto />}
                  {p.statusDraf && <span className="badge todo product-card-flag">Draft</span>}
                </div>
                <div className="product-card-body">
                  <small>{p.kategori ?? "-"}{p.merek && p.merek !== "Tanpa Merek" ? ` · ${p.merek}` : ""}</small>
                  <strong>{p.namaProduk ?? "-"}</strong>
                  <span className="product-card-price">{idr(p.hargaProduk)}</span>
                  <small>Harga diperbarui {dateId(p.hargaUpdatedAt ?? p.createdAt)}</small>
                  {p.namaPenyedia && <small>{p.namaPenyedia}</small>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
      <Pager page={page} setPage={setPage} total={total} totalPages={totalPages} />
    </Panel>
  );
}
