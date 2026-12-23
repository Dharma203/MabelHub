"use client";

import { NoPhoto } from "@/components/ui/no-photo";
import Link from "next/link";
import { use, useEffect, useState } from "react";

import { catalogPhotoUrl, catalogPhotoKeyOf, isPlaceholderPhoto } from "@/lib/katalog-photos";
import type { PriceHistoryEntry } from "@/lib/price-history";
import { idr } from "@/lib/qms-tasks";

import { EmptyRow, Panel } from "@/components/ui/panel";

type Product = {
  namaProduk?: string;
  kategori?: string;
  subKategori?: string;
  merek?: string;
  sku?: string;
  statusDraf?: boolean;
  hargaProduk?: number;
  hargaPartner?: number;
  hargaB2C?: number;
  hargaSetelahPajak?: number;
  jumlahStok?: number;
  satuanProduk?: string;
  minimumPembelian?: number;
  tkdnBmp?: number;
  namaPenyedia?: string;
  jenisPenyedia?: string;
  lokasiPenyedia?: string;
  kodeKbki?: string;
  garansi?: string;
  beratProduk?: string;
  dimensiProduk?: string;
  deskripsi?: string;
  fotoUtama?: string;
  fotoLainnya?: string[];
  spesifikasiDetail?: Record<string, string>;
  hargaUpdatedAt?: string;
  riwayatHarga?: PriceHistoryEntry[];
};

const label = (k: string) => k.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase());
const full = (url: string) => {
  const key = catalogPhotoKeyOf(url);
  return key ? catalogPhotoUrl(key) : url;
};

export default function CatalogDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [p, setP] = useState<Product | null>(null);
  const [active, setActive] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/katalog-produk/${encodeURIComponent(id)}`, { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { product?: Product; error?: string };
        if (!res.ok || !json.product) throw new Error(json.error ?? "Gagal memuat produk");
        setP(json.product);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat produk");
      }
    })();
    return () => controller.abort();
  }, [id]);

  const back = <Link className="text-button" href="/qms/catalog">← Kembali ke katalog</Link>;
  if (error) return <Panel title="Detail Produk" actions={back}><div className="error-box" role="alert" style={{ margin: 16 }}>{error}</div></Panel>;
  if (!p) return <Panel title="Detail Produk" actions={back}><div className="loading">Memuat data…</div></Panel>;

  const photos = [p.fotoUtama, ...(p.fotoLainnya ?? [])].filter((u): u is string => !!u && !isPlaceholderPhoto(u));
  const info: [string, string | number | undefined][] = [
    ["SKU", p.sku],
    ["Kategori", [p.kategori, p.subKategori].filter(Boolean).join(" / ")],
    ["Merek", p.merek],
    ["SRP (B2G)", p.hargaProduk ? idr(p.hargaProduk) : "Belum diisi"],
    ["Harga Partner (B2B)", p.hargaPartner ? idr(p.hargaPartner) : "Belum diisi"],
    ["Harga B2C", p.hargaB2C ? idr(p.hargaB2C) : "Belum diisi"],
    ["Harga setelah pajak", p.hargaSetelahPajak ? idr(p.hargaSetelahPajak) : undefined],
    ["Stok", p.jumlahStok != null ? `${p.jumlahStok} ${p.satuanProduk ?? ""}`.trim() : undefined],
    ["Minimum pembelian", p.minimumPembelian],
    ["TKDN + BMP", p.tkdnBmp != null ? `${p.tkdnBmp}%` : undefined],
    ["Penyedia", [p.namaPenyedia, p.jenisPenyedia].filter(Boolean).join(" · ")],
    ["Lokasi penyedia", p.lokasiPenyedia],
    ["Kode KBKI", p.kodeKbki],
    ["Garansi", p.garansi],
    ["Berat", p.beratProduk],
    ["Dimensi", p.dimensiProduk],
  ];
  const specs = Object.entries(p.spesifikasiDetail ?? {}).filter(([, v]) => Boolean(v));

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <Panel kicker="Product Catalog" title={p.namaProduk ?? "Detail Produk"} actions={back}>
        <div className="product-detail">
          <div>
            <div className="product-detail-img">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {photos.length ? <img src={full(photos[active] ?? photos[0])} alt={p.namaProduk ?? "Produk"} /> : <NoPhoto />}
            </div>
            {photos.length > 1 && (
              <div className="product-detail-thumbs">
                {photos.map((u, i) => (
                  <button key={u} type="button" aria-label={`Foto ${i + 1}`} className={i === active ? "active" : ""} onClick={() => setActive(i)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={full(u)} alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <span className={`badge ${p.statusDraf ? "todo" : "completed"}`}>{p.statusDraf ? "Draft" : "Aktif"}</span>
            <p className="product-detail-price">{idr(p.hargaProduk)}</p>
            <dl className="product-detail-info">
              {info.filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => (
                <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          </div>
        </div>
      </Panel>
      <Panel title="Riwayat Perubahan Harga">
        {(p.riwayatHarga ?? []).length === 0 ? <EmptyRow text="Belum ada perubahan harga." /> : (
          <div className="table-wrap" tabIndex={0}>
            <table className="stack">
              <thead><tr>{["Tanggal", "Harga Tayang", "Harga Partner", "Diubah oleh"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {(p.riwayatHarga ?? []).map((h) => (
                  <tr key={h.tanggal}>
                    <td data-label="Tanggal" data-primary="">{new Date(h.tanggal).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</td>
                    <td data-label="Harga Tayang">{idr(h.hargaSebelum)} → {idr(h.hargaSesudah)}</td>
                    <td data-label="Harga Partner">{idr(h.partnerSebelum)} → {idr(h.partnerSesudah)}</td>
                    <td data-label="Diubah oleh">{h.user}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel title="Deskripsi">
        <p style={{ margin: 0, padding: 20, whiteSpace: "pre-line", lineHeight: 1.6, fontSize: 13 }}>{p.deskripsi || "Tidak ada deskripsi untuk produk ini."}</p>
      </Panel>
      <Panel title="Spesifikasi Teknis">
        {specs.length === 0 ? <EmptyRow text="Belum ada spesifikasi." /> : (
          <dl className="product-detail-info" style={{ padding: "4px 20px 16px" }}>
            {specs.map(([k, v]) => <div key={k}><dt>{label(k)}</dt><dd>{v}</dd></div>)}
          </dl>
        )}
      </Panel>
    </div>
  );
}
