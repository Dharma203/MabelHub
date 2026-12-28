"use client";

import { NoPhoto } from "@/components/ui/no-photo";
import { useEffect, useState, useSyncExternalStore } from "react";

import { Pager } from "@/components/ui/data-table";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";
import { catalogThumbUrl, isPlaceholderPhoto } from "@/lib/katalog-photos";
import { CATALOG_LAINNYA_LABEL, CATALOG_MAIN_LABEL, categoryKeyOfCatalogLabel, categoryLabel } from "@/lib/roles";
import { subcategoriesForGroup, subcategoriesForMainProductGroup, type SubCategoryMapping } from "@/lib/eproc-product-fields";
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

// Laptop: 40 (habis dibagi 4/5/10 kolom). Mobile (<720px, 2 kolom): 6.
const DESKTOP_PAGE_SIZE = 40;
const MOBILE_PAGE_SIZE = 6;
const MOBILE_QUERY = "(max-width: 719px)";

const hasMedia = () => typeof window.matchMedia === "function";
const watchMobile = (notify: () => void) => {
  if (!hasMedia()) return () => {};
  const mq = window.matchMedia(MOBILE_QUERY);
  mq.addEventListener("change", notify);
  return () => mq.removeEventListener("change", notify);
};
const isMobile = () => hasMedia() && window.matchMedia(MOBILE_QUERY).matches;

/** Pilihan Main Product / Lainnya sudah berupa label katalog; kategori lain dari kunci. */
const labelOf = (choice: string) => (categoryKeyOfCatalogLabel(choice) ? choice : categoryLabel(choice));

/** Kartu katalog untuk mengisi Daftar Produk: klik kartu = produk masuk, klik lagi = qty bertambah. */
export function CatalogCardPicker({
  onPick,
  counts,
  categories,
  mappings,
  penyedia,
  fixedKategori,
  excludeKategori,
  priceOf = (p) => p.hargaProduk,
  kicker = "Dari katalog",
  title = "Pilih Produk",
  mobilePageSize = MOBILE_PAGE_SIZE,
}: {
  onPick: (product: PickerProduct) => void;
  /** Jumlah per produk yang sudah masuk daftar. */
  counts: Record<string, number>;
  categories: readonly string[];
  mappings: readonly SubCategoryMapping[];
  /** Hanya produk dari penyedia (bendera) ini; "" = belum ada produk ditampilkan, undefined = semua. */
  penyedia?: string;
  /** Kunci daftar ke satu kategori katalog (filter Kategori disembunyikan), atau keluarkan satu kategori. */
  fixedKategori?: string;
  excludeKategori?: string;
  priceOf?: (product: PickerProduct) => number | undefined;
  kicker?: string;
  title?: string;
  /** Jumlah kartu per halaman di layar sempit. */
  mobilePageSize?: number;
}) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [kategori, setKategori] = useState("");
  const [subKategori, setSubKategori] = useState("");
  const PAGE_SIZE = useSyncExternalStore(watchMobile, () => (isMobile() ? mobilePageSize : DESKTOP_PAGE_SIZE), () => DESKTOP_PAGE_SIZE);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PickerProduct[]>([]);
  const [total, setTotal] = useState(0);
  // Ukuran halaman bisa berubah (rotasi/resize); halaman tidak boleh melewati yang terakhir.
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, totalPages);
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
    if (penyedia === "") return;
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ limit: String(PAGE_SIZE), page: String(current), search: term, sort: "nama_asc" });
        if (penyedia) params.set("penyedia", penyedia);
        if (fixedKategori) params.set("kategori", fixedKategori);
        else if (kategori) params.set("kategori", labelOf(kategori));
        else if (excludeKategori) params.set("excludeKategori", excludeKategori);
        if (subKategori) params.set("subKategori", subKategori);
        const res = await fetch(`/api/katalog-produk?${params}`, { cache: "no-store", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { items?: PickerProduct[]; total?: number; error?: string };
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat katalog");
        const items = json.items ?? [];
        setRows(items);
        setTotal(json.total ?? 0);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat katalog");
      } finally {
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [term, current, PAGE_SIZE, kategori, subKategori, penyedia, fixedKategori, excludeKategori]);

  const waiting = penyedia === "";
  const shown = waiting ? [] : rows;
  const activeKategori = fixedKategori ?? kategori;
  const groupKey = categoryKeyOfCatalogLabel(activeKategori) ?? activeKategori;
  const subOptions = !activeKategori
    ? []
    : fixedKategori === CATALOG_MAIN_LABEL
      ? subcategoriesForMainProductGroup(mappings, groupKey, "MAIN")
      : subcategoriesForGroup(mappings, groupKey);
  const categoryChoices = categories
    .flatMap((c) => (c === "MAIN_PRODUCT_DAN_LAINNYA" ? [CATALOG_MAIN_LABEL, CATALOG_LAINNYA_LABEL] : [c]))
    .filter((c) => c !== excludeKategori);

  return (
    <Panel
      kicker={kicker}
      title={title}
      actions={
        <div className="table-tools catalog-picker-filters">
          {!fixedKategori && <label className="filter-field"><span>Kategori</span>
            <select value={kategori} onChange={(e) => { setKategori(e.target.value); setSubKategori(""); setPage(1); }}>
              <option value="">Semua Kategori</option>
              {categoryChoices.map((c) => <option key={c} value={c}>{labelOf(c)}</option>)}
            </select>
          </label>}
          <label className="filter-field"><span>Sub Kategori</span>
            <select value={subKategori} disabled={!activeKategori} onChange={(e) => { setSubKategori(e.target.value); setPage(1); }}>
              <option value="">{activeKategori ? "Semua Sub Kategori" : "Pilih kategori dahulu"}</option>
              {subOptions.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <div className="filter-field"><span>Cari</span><SearchBox bare value={q} onChange={setQ} label="Cari produk katalog" placeholder="Cari nama, merek, kategori" /></div>
        </div>
      }
    >
      <>
        {error && <div className="error-box" role="alert" style={{ margin: 16 }}>{error}</div>}
        {waiting ? (
          <EmptyRow text="Pilih Bendera terlebih dahulu." />
        ) : (
          !error && !loading && rows.length === 0 && <EmptyRow text="Produk tidak ditemukan." />
        )}
        <div className="product-grid compact">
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
                  <span className="product-card-price">{idr(priceOf(p))}</span>
                </div>
              </button>
            );
          })}
        </div>
        {!waiting && loading && <div className="loading">Memuat data…</div>}
        {!waiting && <Pager page={current} setPage={setPage} total={total} totalPages={totalPages} />}
      </>
    </Panel>
  );
}
