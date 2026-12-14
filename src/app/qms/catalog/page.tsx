"use client";

import { useEffect, useState } from "react";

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
};

export default function CatalogPage() {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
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
        const params = new URLSearchParams({ status: "all", limit: "20", page: String(page), search: term });
        const res = await fetch(`/api/katalog-produk?${params}`, { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { items?: Product[]; total?: number; totalPages?: number; error?: string };
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat katalog");
        setRows(json.items ?? []);
        setTotal(json.total ?? 0);
        setTotalPages(json.totalPages ?? 1);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat katalog");
      } finally {
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [term, page]);

  return (
    <Panel
      kicker="Master data produk"
      title={`Product Catalog (${total})`}
      actions={
        <SearchBox bare value={q} onChange={setQ} label="Cari produk" placeholder="Cari nama, merek, kategori" />
      }
    >
      {error && <div className="error-box" role="alert" style={{ margin: 16 }}>{error}</div>}
      {loading ? (
        <div className="loading">Memuat data…</div>
      ) : rows.length === 0 ? (
        <EmptyRow text="Produk tidak ditemukan." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr>{["No.", "Product Name", "Category", "Brand", "Harga", "Status"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((p, i) => (
                <tr key={p._id}>
                  <td>{(page - 1) * 20 + i + 1}</td>
                  <td>{p.namaProduk ?? "-"}</td>
                  <td>{p.kategori ?? "-"}</td>
                  <td>{p.merek ?? "-"}</td>
                  <td>{idr(p.hargaProduk)}</td>
                  <td><span className={`badge ${p.statusDraf ? "todo" : "completed"}`}>{p.statusDraf ? "Draft" : "Aktif"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} setPage={setPage} total={total} totalPages={totalPages} />
    </Panel>
  );
}
