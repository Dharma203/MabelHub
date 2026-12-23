"use client";

import { Loader2, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { CardToolbar, ContentCard } from "@/components/metronic/content-card";
import { PageHeader } from "@/components/metronic/page-header";
import { useSession } from "@/components/session/SessionProvider";
import { Toast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { DataPagination } from "@/components/ui/data-pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { CATALOG_MAIN_LABEL } from "@/lib/roles";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Input } from "@/components/ui/input";
import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { B2C_ROLES } from "@/lib/harga-b2c";

type Product = {
  id: string;
  namaProduk?: string;
  kategori?: string;
  subKategori?: string;
  merek?: string;
  hargaProduk?: number;
  hargaPartner?: number;
  hargaB2C?: number;
  hargaB2CUpdatedAt?: string;
  hargaB2CUpdatedBy?: string;
};
type Page = { data: Product[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };

const MAIN_PRODUCT = CATALOG_MAIN_LABEL;
const digits = (v: string) => v.replace(/[^0-9]/g, "");
const thousands = (v: string) => (v ? Number(v).toLocaleString("id-ID") : "");

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", credentials: "include", ...init });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Permintaan gagal");
  return json as T;
}

export default function HargaB2cPage() {
  const { user, loading: sessionLoading } = useSession();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [onlyMain, setOnlyMain] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [result, setResult] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [toast, setToast] = useState("");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  const allowed = !!user && (B2C_ROLES as readonly string[]).includes(user.role);

  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(q);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), search: term });
    if (onlyMain) params.set("kategori", MAIN_PRODUCT);
    try {
      setResult(await request<Page>(`/api/harga-b2c?${params}`));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat produk");
    }
  }, [page, pageSize, term, onlyMain]);

  useEffect(() => {
    if (!allowed) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- memuat data dari API saat filter berubah
    void load();
  }, [allowed, load]);

  async function save(p: Product) {
    const text = edits[p.id];
    if (text === undefined || busyId) return;
    setBusyId(p.id);
    setSaveError("");
    try {
      await request(`/api/harga-b2c`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: p.id, hargaB2C: text === "" ? null : Number(text) }),
      });
      setEdits(({ [p.id]: _removed, ...rest }) => rest);
      setToast(`Harga B2C "${p.namaProduk ?? ""}" disimpan`);
      await load();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Gagal menyimpan");
    } finally {
      setBusyId("");
    }
  }

  if (sessionLoading) return <div className="p-6"><Loader2 className="size-4 animate-spin" aria-label="Memuat" /></div>;
  if (!allowed) {
    return (
      <div className="p-6">
        <EmptyState title="Tidak berwenang" description="Hanya Superadmin, Leader Project, dan Admin Procurement yang dapat mengisi Harga B2C." />
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <PageHeader
        title="Harga B2C"
        description="Harga B2C dipakai SPH untuk klien swasta B2C. B2B memakai Harga Partner, B2G memakai SRP. Kosongkan kolom lalu Simpan untuk menghapus harga."
        breadcrumbs={[{ label: "Manajemen" }, { label: "Harga B2C" }]}
      />
      <ContentCard>
        <CardToolbar>
          <div className="relative min-w-64 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input aria-label="Cari produk" className="pl-9" placeholder="Cari nama, merek, atau sub kategori" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            Tampilkan
            <select
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={onlyMain ? "main" : "all"}
              onChange={(e) => {
                setOnlyMain(e.target.value === "main");
                setPage(1);
              }}
            >
              <option value="main">Main Product saja</option>
              <option value="all">Semua produk</option>
            </select>
          </label>
        </CardToolbar>
        {saveError && <ErrorNotice className="m-4" message={saveError} />}
        {error ? (
          <ErrorNotice className="m-4" message={error} onRetry={() => void load()} />
        ) : !result ? (
          <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden /> Memuat produk…</div>
        ) : result.data.length === 0 ? (
          <EmptyState title="Produk tidak ditemukan" description="Ubah kata kunci atau pilih Semua produk." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  {["Produk", "Merek", "SRP (B2G)", "Harga Partner (B2B)", "Harga B2C", "Terakhir diubah", ""].map((h, i) => (
                    <th key={i} className="px-4 py-2 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.data.map((p) => {
                  const value = edits[p.id] ?? (p.hargaB2C ? String(p.hargaB2C) : "");
                  const dirty = edits[p.id] !== undefined;
                  return (
                    <tr key={p.id} className="border-t border-border align-top">
                      <td className="max-w-80 px-4 py-3">
                        <div className="font-semibold">{p.namaProduk ?? "-"}</div>
                        <div className="text-xs text-muted-foreground">{p.subKategori || p.kategori || "-"}</div>
                      </td>
                      <td className="px-4 py-3">{p.merek || "-"}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatRupiah(p.hargaProduk ?? 0)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{p.hargaPartner ? formatRupiah(p.hargaPartner) : <span className="text-muted-foreground">Belum ada</span>}</td>
                      <td className="px-4 py-3">
                        <Input
                          aria-label={`Harga B2C ${p.namaProduk ?? ""}`}
                          inputMode="numeric"
                          className="w-40"
                          placeholder="Belum diisi"
                          value={thousands(value)}
                          onChange={(e) => setEdits((prev) => ({ ...prev, [p.id]: digits(e.target.value) }))}
                        />
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {p.hargaB2CUpdatedAt ? `${fmtDate(p.hargaB2CUpdatedAt)} · ${p.hargaB2CUpdatedBy ?? "-"}` : "-"}
                      </td>
                      <td className="px-4 py-3">
                        <Button type="button" disabled={!dirty || busyId === p.id} onClick={() => void save(p)}>
                          {busyId === p.id ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                          Simpan
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {result && result.data.length > 0 && (
          <DataPagination
            page={result.pagination.page}
            pageSize={pageSize}
            total={result.pagination.total}
            totalPages={result.pagination.totalPages}
            onPageChange={setPage}
            onPageSizeChange={(n) => {
              setPageSize(n);
              setPage(1);
            }}
          />
        )}
      </ContentCard>
      {toast && <Toast key={toast} message={toast} onDone={() => setToast("")} />}
    </div>
  );
}
