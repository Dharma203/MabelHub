"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  Inbox,
  Loader2,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { useSession } from "@/components/session/SessionProvider";
import ConfirmModal from "@/components/modals/ConfirmModal";
import { Toast } from "@/components/Toast";
import MultiSelectFilter from "@/components/ui/MultiSelectFilter";
import { cn } from "@/lib/cn";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { getPageWindow, pageRange } from "@/lib/pagination";
import { formatSegmen } from "@/lib/segmen";
import {
  DEFAULT_SORT,
  DELAY_MS,
  type SortDir,
  type SortKey,
} from "@/lib/e-procurement-query";

type EProcItem = {
  id?: string;
  merek?: string;
  subKategori?: string;
  spesifikasi?: string;
  qty?: number | string;
  paguPerItem?: number | string;
  hargaTayang?: number | string;
  linkInaproc?: string;
  linkEcom?: string;
};

type EProcRow = {
  requestId: string;
  requestor: string;
  pemohon: string;
  lokasi: string;
  segmen: string;
  deadlineUsulan: string | Date;
  tanggalSubmit: string | Date;
  catatan?: string;
  items?: EProcItem[];
};

type Pagination = { page: number; pageSize: number; total: number; totalPages: number };

type FacetOptions = {
  segmen: string[];
  pemohon: string[];
  requestor: string[];
  lokasi: string[];
};

type ListResponse = {
  data: EProcRow[];
  pagination: Pagination;
  options: FacetOptions;
  /** Jam server saat query dijalankan; umur request dihitung dari sini. */
  serverNow: string;
};

/** Filter yang baru berlaku setelah tombol Terapkan ditekan. */
type FilterState = {
  q: string;
  segmen: string[];
  pemohon: string[];
  requestor: string[];
  lokasi: string[];
  keterlambatan: "" | "normal" | "terlambat";
  dateFrom: string;
  dateTo: string;
};

const PAGE_SIZES = [10, 25, 50, 100];

const EMPTY_PAGINATION: Pagination = { page: 1, pageSize: 25, total: 0, totalPages: 1 };
const EMPTY_FILTERS: FilterState = {
  q: "",
  segmen: [],
  pemohon: [],
  requestor: [],
  lokasi: [],
  keterlambatan: "",
  dateFrom: "",
  dateTo: "",
};
const EMPTY_OPTIONS: FacetOptions = { segmen: [], pemohon: [], requestor: [], lokasi: [] };

/** "4 hari lalu" untuk kolom masuk; tanggal penuh tetap ada di title. */
function umurMasuk(value: string | Date, nowMs: number): string {
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return "-";
  const days = Math.floor((nowMs - t) / 86_400_000);
  if (days <= 0) return "Hari ini";
  if (days === 1) return "1 hari lalu";
  return `${days} hari lalu`;
}

function countActiveFilters(f: FilterState): number {
  return (
    (f.q ? 1 : 0) +
    f.segmen.length +
    f.pemohon.length +
    f.requestor.length +
    f.lokasi.length +
    (f.keterlambatan ? 1 : 0) +
    (f.dateFrom ? 1 : 0) +
    (f.dateTo ? 1 : 0)
  );
}

function sameFilters(a: FilterState, b: FilterState): boolean {
  return (
    a.q === b.q &&
    a.keterlambatan === b.keterlambatan &&
    a.dateFrom === b.dateFrom &&
    a.dateTo === b.dateTo &&
    a.segmen.join("\u0000") === b.segmen.join("\u0000") &&
    a.pemohon.join("\u0000") === b.pemohon.join("\u0000") &&
    a.requestor.join("\u0000") === b.requestor.join("\u0000") &&
    a.lokasi.join("\u0000") === b.lokasi.join("\u0000")
  );
}

export default function EProcurementResponsePage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();

  // Draft = yang sedang diisi; applied = yang dipakai request (hanya berubah lewat Terapkan).
  const [draft, setDraft] = useState<FilterState>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<FilterState>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [rows, setRows] = useState<EProcRow[]>([]);
  const [pagination, setPagination] = useState<Pagination>(EMPTY_PAGINATION);
  const [options, setOptions] = useState<FacetOptions>(EMPTY_OPTIONS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [openDetail, setOpenDetail] = useState<string | null>(null);
  const [takingId, setTakingId] = useState<string | null>(null);
  const [confirmTakeId, setConfirmTakeId] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  // Jam server dipakai untuk umur request supaya label tidak berubah antar-render.
  const [nowMs, setNowMs] = useState(0);

  const searchRef = useRef<HTMLInputElement>(null);
  const isAdmin = user?.role === "SUPERADMIN" || user?.role === "ADMIN";
  const activeCount = countActiveFilters(applied);
  const dirty = !sameFilters(draft, applied);

  useEffect(() => {
    if (!sessionLoading && user && !isAdmin) router.replace("/dashboard-request");
  }, [sessionLoading, user, isAdmin, router]);

  useEffect(() => {
    if (sessionLoading || !user) return;

    const controller = new AbortController();
    (async () => {
      setRefreshing(true);
      setError("");
      try {
        const params = new URLSearchParams({
          paginated: "1",
          page: String(page),
          pageSize: String(pageSize),
          sort: sort.key,
          dir: sort.dir,
        });
        if (applied.q) params.set("q", applied.q);
        for (const field of ["segmen", "pemohon", "requestor", "lokasi"] as const) {
          if (applied[field].length) params.set(field, applied[field].join(","));
        }
        if (applied.keterlambatan) params.set("keterlambatan", applied.keterlambatan);
        if (applied.dateFrom) params.set("dateFrom", applied.dateFrom);
        if (applied.dateTo) params.set("dateTo", applied.dateTo);

        const res = await fetch(`/api/e-procurement/requests?${params}`, {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });
        const json = (await res.json().catch(() => ({}))) as Partial<ListResponse> & {
          error?: string;
        };
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat request");

        const next = json.pagination ?? EMPTY_PAGINATION;
        setRows(json.data ?? []);
        setNowMs(new Date(json.serverNow ?? 0).getTime());
        setPagination(next);
        if (json.options) setOptions(json.options);
        // Filter menyempit bisa menyisakan halaman kosong: mundur ke halaman yang ada.
        if (next.page !== page) setPage(next.page);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat request");
        setRows([]);
      } finally {
        setRefreshing(false);
        setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [sessionLoading, user, applied, sort, page, pageSize, reloadKey]);

  const applyFilters = () => {
    setApplied(draft);
    setPage(1);
  };

  const resetFilters = () => {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
  };

  const toggleSort = (key: SortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : // Default arah: tanggal & angka mulai dari terbaru/terbesar.
          { key, dir: key === "tanggalSubmit" || key === "deadlineUsulan" || key === "totalQty" || key === "itemCount" ? "desc" : "asc" },
    );
    setPage(1);
  };

  async function handleConfirmTake() {
    if (!confirmTakeId) return;
    const requestId = confirmTakeId;
    try {
      setError("");
      setTakingId(requestId);
      const res = await fetch(
        `/api/e-procurement/requests/${encodeURIComponent(requestId)}/take`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error ?? "Gagal mengambil request");
      setToast(`Request ${requestId} diambil.`);
      setReloadKey((k) => k + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengambil request");
    } finally {
      setTakingId(null);
      setConfirmTakeId(null);
    }
  }

  const { from, to } = pageRange(pagination.page, pagination.pageSize, pagination.total);
  const windowPages = getPageWindow(pagination.page, pagination.totalPages, 5);

  const segmenOptions = useMemo(
    () => options.segmen.map((v) => ({ value: v, label: formatSegmen(v) })),
    [options.segmen],
  );

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Request E-Procurement
            </h1>
            <p className="mt-1.5 text-sm font-medium text-slate-500">
              Antrean request yang belum diambil admin.
            </p>
          </div>
          <span className="rounded-full border border-indigo-100 bg-white px-3 py-1 text-xs font-bold text-indigo-700 tabular-nums">
            {pagination.total} belum diambil
          </span>
        </header>

        {error ? (
          <div
            role="alert"
            className="mt-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span className="flex-1">{error}</span>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-rose-700"
            >
              Coba lagi
            </button>
          </div>
        ) : null}

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Toolbar: pencarian cepat + panel filter */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 sm:p-4">
            <div className="relative min-w-0 flex-1 sm:max-w-md">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <input
                ref={searchRef}
                type="search"
                value={draft.q}
                onChange={(e) => setDraft((d) => ({ ...d, q: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyFilters();
                }}
                placeholder="Cari request ID, requestor, pemohon, lokasi..."
                aria-label="Cari request"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-8 text-xs text-slate-800 placeholder:text-slate-500 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:text-sm"
              />
              {draft.q ? (
                <button
                  type="button"
                  onClick={() => {
                    setDraft((d) => ({ ...d, q: "" }));
                    searchRef.current?.focus();
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              aria-controls="eproc-filters"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors",
                showFilters || activeCount
                  ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
              Filter
              {activeCount ? (
                <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white tabular-nums">
                  {activeCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={applyFilters}
              disabled={!dirty}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              Terapkan
            </button>

            {activeCount ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
                Hapus filter
              </button>
            ) : null}
          </div>

          {showFilters ? (
            <div
              id="eproc-filters"
              className="relative z-20 grid gap-3 border-b border-slate-100 bg-slate-50/60 p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-3 xl:grid-cols-6"
            >
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Segmen
                </span>
                <MultiSelectFilter
                  label="Segmen"
                  options={segmenOptions}
                  value={draft.segmen}
                  onChange={(segmen) => setDraft((d) => ({ ...d, segmen }))}
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Pemohon
                </span>
                <MultiSelectFilter
                  label="Pemohon"
                  options={options.pemohon.map((v) => ({ value: v, label: v }))}
                  value={draft.pemohon}
                  onChange={(pemohon) => setDraft((d) => ({ ...d, pemohon }))}
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Requestor
                </span>
                <MultiSelectFilter
                  label="Requestor"
                  options={options.requestor.map((v) => ({ value: v, label: v }))}
                  value={draft.requestor}
                  onChange={(requestor) => setDraft((d) => ({ ...d, requestor }))}
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Lokasi
                </span>
                <MultiSelectFilter
                  label="Lokasi"
                  options={options.lokasi.map((v) => ({ value: v, label: v }))}
                  value={draft.lokasi}
                  onChange={(lokasi) => setDraft((d) => ({ ...d, lokasi }))}
                />
              </label>

              <div>
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Umur request
                </span>
                <select
                  aria-label="Filter umur request"
                  value={draft.keterlambatan}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      keterlambatan: e.target.value as FilterState["keterlambatan"],
                    }))
                  }
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="">Semua umur</option>
                  <option value="normal">Belum 3 hari</option>
                  <option value="terlambat">Lewat 3 hari</option>
                </select>
              </div>

              <div>
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Tanggal masuk
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    lang="id"
                    value={draft.dateFrom}
                    max={draft.dateTo || undefined}
                    onChange={(e) => setDraft((d) => ({ ...d, dateFrom: e.target.value }))}
                    aria-label="Tanggal masuk dari"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <span className="text-xs text-slate-400">–</span>
                  <input
                    type="date"
                    lang="id"
                    value={draft.dateTo}
                    min={draft.dateFrom || undefined}
                    onChange={(e) => setDraft((d) => ({ ...d, dateTo: e.target.value }))}
                    aria-label="Tanggal masuk sampai"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>
            </div>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-auto md:w-[17%]" />
                <col className="hidden w-[12%] md:table-column" />
                <col className="hidden w-[12%] md:table-column" />
                <col className="hidden w-[10%] md:table-column" />
                <col className="hidden w-[12%] md:table-column" />
                <col className="hidden w-[5%] md:table-column" />
                <col className="hidden w-[5%] md:table-column" />
                <col className="w-[76px] sm:w-[16%] md:w-[9%]" />
                <col className="hidden w-[11%] md:table-column" />
                <col className="w-[88px]" />
              </colgroup>
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {/* 26px = lebar tombol expand (20px) + gap (6px) di sel. */}
                  <SortableTh
                    label="Request ID"
                    sortKey="requestId"
                    sort={sort}
                    onSort={toggleSort}
                    indent={18}
                  />
                  <SortableTh
                    label="Requestor"
                    sortKey="requestor"
                    sort={sort}
                    onSort={toggleSort}
                    className="hidden md:table-cell"
                  />
                  <SortableTh
                    label="Pemohon"
                    sortKey="pemohon"
                    sort={sort}
                    onSort={toggleSort}
                    className="hidden md:table-cell"
                  />
                  <SortableTh
                    label="Segmen"
                    sortKey="segmen"
                    sort={sort}
                    onSort={toggleSort}
                    className="hidden md:table-cell"
                  />
                  <SortableTh
                    label="Lokasi"
                    sortKey="lokasi"
                    sort={sort}
                    onSort={toggleSort}
                    className="hidden md:table-cell"
                  />
                  <SortableTh
                    label="Barang"
                    sortKey="itemCount"
                    sort={sort}
                    onSort={toggleSort}
                    align="right"
                    className="hidden md:table-cell"
                  />
                  <SortableTh
                    label="Qty"
                    sortKey="totalQty"
                    sort={sort}
                    onSort={toggleSort}
                    align="right"
                    className="hidden md:table-cell"
                  />
                  <SortableTh
                    label="Masuk"
                    sortKey="tanggalSubmit"
                    sort={sort}
                    onSort={toggleSort}
                  />
                  <SortableTh
                    label="Deadline"
                    sortKey="deadlineUsulan"
                    sort={sort}
                    onSort={toggleSort}
                    className="hidden md:table-cell"
                  />
                  <th
                    scope="col"
                    className="whitespace-nowrap px-3 py-3 pr-6 text-right sm:pr-8"
                  >
                    Aksi
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <SkeletonRows />
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-14">
                      <div className="flex flex-col items-center gap-2 text-center">
                        <Inbox className="h-8 w-8 text-slate-300" aria-hidden />
                        <p className="text-sm font-semibold text-slate-700">
                          {activeCount ? "Tidak ada request yang cocok" : "Antrean kosong"}
                        </p>
                        <p className="max-w-sm text-xs text-slate-500">
                          {activeCount
                            ? "Longgarkan pencarian atau filter untuk melihat request lain."
                            : "Semua request sudah diambil admin. Daftar ini terisi saat sales mengirim request baru."}
                        </p>
                        {activeCount ? (
                          <button
                            type="button"
                            onClick={resetFilters}
                            className="mt-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                          >
                            Hapus filter
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => {
                    const isOpen = openDetail === r.requestId;
                    return (
                      <React.Fragment key={r.requestId}>
                        <Row
                          row={r}
                          isOpen={isOpen}
                          isTaking={takingId === r.requestId}
                          onToggle={() => setOpenDetail(isOpen ? null : r.requestId)}
                          onTake={() => setConfirmTakeId(r.requestId)}
                          nowMs={nowMs}
                        />
                        {isOpen ? <DetailRow row={r} /> : null}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Paginasi */}
          <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <span>Tampilkan</span>
              <select
                aria-label="Baris per halaman"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <span className="tabular-nums">
                Menampilkan {from}–{to} dari {pagination.total}
              </span>
              {refreshing ? (
                <span className="inline-flex items-center gap-1 text-slate-400" role="status">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                  memuat
                </span>
              ) : null}
            </div>

            <nav className="flex items-center gap-1" aria-label="Navigasi halaman">
              <PageIcon
                label="Halaman pertama"
                disabled={pagination.page <= 1}
                onClick={() => setPage(1)}
              >
                <ChevronsLeft className="h-4 w-4" aria-hidden />
              </PageIcon>
              <PageIcon
                label="Halaman sebelumnya"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </PageIcon>

              {windowPages.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p)}
                  aria-label={`Halaman ${p}`}
                  aria-current={p === pagination.page ? "page" : undefined}
                  className={cn(
                    "h-8 min-w-8 rounded-lg px-2 text-xs font-bold tabular-nums transition-colors",
                    p === pagination.page
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100",
                  )}
                >
                  {p}
                </button>
              ))}

              <PageIcon
                label="Halaman berikutnya"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              >
                <ChevronRight className="h-4 w-4" aria-hidden />
              </PageIcon>
              <PageIcon
                label="Halaman terakhir"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage(pagination.totalPages)}
              >
                <ChevronsRight className="h-4 w-4" aria-hidden />
              </PageIcon>
            </nav>
          </div>
        </section>
      </div>

      <ConfirmModal
        open={!!confirmTakeId}
        loading={takingId === confirmTakeId}
        title="Ambil request ini?"
        message={`Request ${confirmTakeId} akan masuk ke daftar Anda dan hilang dari antrean admin lain.`}
        confirmText="AMBIL REQUEST"
        onConfirm={handleConfirmTake}
        onCancel={() => setConfirmTakeId(null)}
      />

      {toast ? <Toast message={toast} onDone={() => setToast("")} /> : null}
    </div>
  );
}

function SortableTh({
  label,
  sortKey,
  sort,
  onSort,
  align = "left",
  indent = 0,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sort: { key: SortKey; dir: SortDir };
  onSort: (key: SortKey) => void;
  align?: "left" | "right";
  /** Geser label sejauh ini agar sejajar dengan teks sel yang punya ikon di depannya. */
  indent?: number;
  className?: string;
}) {
  const active = sort.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;

  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn("whitespace-nowrap px-3 py-3", className)}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={`Urutkan menurut ${label}`}
        className={cn(
          "inline-flex w-full items-center gap-1 rounded px-0 py-0 text-left text-[11px] font-bold uppercase tracking-wider transition-colors hover:text-slate-800",
          align === "right" && "justify-end",
          active ? "text-slate-900" : "text-slate-500",
        )}
      >
        {/* Ikon sort di kanan untuk kolom teks, di kiri untuk kolom angka agar
            tepi kanan label sejajar dengan tepi kanan angka. */}
        {indent ? <span aria-hidden style={{ width: indent }} className="shrink-0" /> : null}
        {align === "right" ? (
          <>
            <Icon className={cn("h-3 w-3 shrink-0", active ? "text-indigo-600" : "text-slate-300")} aria-hidden />
            {label}
          </>
        ) : (
          <>
            {label}
            <Icon className={cn("h-3 w-3 shrink-0", active ? "text-indigo-600" : "text-slate-300")} aria-hidden />
          </>
        )}
      </button>
    </th>
  );
}

function SkeletonRows() {
  const widths = [
    { w: 130 },
    { w: 90, md: true },
    { w: 90, md: true },
    { w: 80, md: true },
    { w: 80, md: true },
    { w: 24, md: true },
    { w: 24, md: true },
    { w: 70 },
    { w: 70, md: true },
    { w: 40 },
  ];
  return (
    <>
      {Array.from({ length: 6 }).map((_, i) => (
        <tr key={i} aria-hidden className="animate-pulse">
          {widths.map(({ w, md }, j) => (
            <td key={j} className={cn("px-3 py-3", md && "hidden md:table-cell")}>
              <div className="h-3 rounded bg-slate-100" style={{ width: w }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function PageIcon({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function Row({
  row,
  isOpen,
  isTaking,
  onToggle,
  onTake,
  nowMs,
}: {
  row: EProcRow;
  isOpen: boolean;
  isTaking: boolean;
  onToggle: () => void;
  onTake: () => void;
  nowMs: number;
}) {
  const items = row.items ?? [];
  const totalQty = items.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
  const masukMs = new Date(row.tanggalSubmit).getTime();
  const isDelayed = Number.isFinite(masukMs) && nowMs > 0 && nowMs - masukMs > DELAY_MS;

  return (
    <tr
      onClick={onToggle}
      className={cn(
        "cursor-pointer align-top transition-colors hover:bg-slate-50/80",
        isOpen && "bg-indigo-50/40",
      )}
    >
      <td className="px-3 py-3">
        <div className="flex items-start gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            aria-expanded={isOpen}
            aria-label={`${isOpen ? "Tutup" : "Buka"} detail ${row.requestId}`}
            className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          >
            {isOpen ? (
              <ChevronLeft className="h-4 w-4 -rotate-90" aria-hidden />
            ) : (
              <ChevronRight className="h-4 w-4" aria-hidden />
            )}
          </button>
          <div className="min-w-0">
            <div className="truncate font-semibold text-slate-800 tabular-nums" title={row.requestId}>
              {row.requestId}
            </div>
            {isDelayed ? (
              <span
                title="Belum diambil lebih dari 3 hari"
                className="mt-1 inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden />
                TERLAMBAT
              </span>
            ) : null}
            {/* Di layar sempit kolom lain disembunyikan, jadi ringkasannya ikut di sini. */}
            <div className="mt-1 space-y-0.5 text-[11px] leading-snug text-slate-600 md:hidden">
              <div className="truncate font-medium text-slate-800">
                {row.requestor || "-"} · {row.pemohon || "-"}
              </div>
              <div className="truncate">
                {formatSegmen(row.segmen)}
                {row.lokasi ? ` · ${row.lokasi}` : ""}
              </div>
            </div>
          </div>
        </div>
      </td>
      <td className="hidden px-3 py-3 md:table-cell">
        <div className="truncate font-medium text-slate-800" title={row.requestor}>
          {row.requestor || "-"}
        </div>
      </td>
      <td className="hidden px-3 py-3 md:table-cell">
        <div className="truncate text-slate-600" title={row.pemohon}>
          {row.pemohon || "-"}
        </div>
      </td>
      <td className="hidden px-3 py-3 md:table-cell">
        <div className="truncate text-slate-600" title={formatSegmen(row.segmen)}>
          {formatSegmen(row.segmen)}
        </div>
      </td>
      <td className="hidden px-3 py-3 md:table-cell">
        <div className="truncate text-slate-600" title={row.lokasi}>
          {row.lokasi || "-"}
        </div>
      </td>
      <td className="hidden px-3 py-3 text-right font-medium text-slate-700 tabular-nums md:table-cell">
        {items.length}
      </td>
      <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">
        <span className="inline-flex rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">
          {totalQty}
        </span>
      </td>
      <td className="px-3 py-3">
        <div className={cn("truncate font-medium", isDelayed ? "text-rose-700" : "text-slate-700")}>
          {umurMasuk(row.tanggalSubmit, nowMs)}
        </div>
        <div className="text-[11px] text-slate-500 tabular-nums" title={fmtDateTime(row.tanggalSubmit)}>
          {fmtDate(row.tanggalSubmit)}
        </div>
      </td>
      <td className="hidden px-3 py-3 whitespace-nowrap font-medium text-slate-700 tabular-nums md:table-cell">
        {fmtDate(row.deadlineUsulan)}
      </td>
      <td className="whitespace-nowrap px-3 py-3 pr-6 text-right sm:pr-8">
        <button
          type="button"
          disabled={isTaking}
          onClick={(e) => {
            e.stopPropagation();
            onTake();
          }}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-bold text-white transition-colors",
            isTaking
              ? "cursor-not-allowed bg-slate-300"
              : isDelayed
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-indigo-600 hover:bg-indigo-700",
          )}
        >
          {isTaking ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
          {isTaking ? "Mengambil..." : "Ambil"}
        </button>
      </td>
    </tr>
  );
}

function DetailRow({ row }: { row: EProcRow }) {
  const items = row.items ?? [];
  return (
    <tr className="bg-slate-50/70">
      <td colSpan={10} className="px-4 py-5 sm:px-6">
        <dl className="mb-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Waktu submit">{fmtDateTime(row.tanggalSubmit)}</Field>
          <Field label="Pemohon">{row.pemohon || "-"}</Field>
          <Field label="Segmen">{formatSegmen(row.segmen)}</Field>
          <Field label="Lokasi">{row.lokasi || "-"}</Field>
          <div className="sm:col-span-2 lg:col-span-4">
            <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Catatan</dt>
            <dd className="mt-1 whitespace-pre-wrap text-slate-700">{row.catatan?.trim() || "—"}</dd>
          </div>
        </dl>

        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-xs text-slate-500">
            Request ini tidak menyertakan rincian barang.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left font-bold uppercase tracking-wider text-slate-500">
                  <th scope="col" className="px-3 py-2">Merek</th>
                  <th scope="col" className="px-3 py-2">Sub kategori</th>
                  <th scope="col" className="px-3 py-2">Spesifikasi</th>
                  <th scope="col" className="px-3 py-2 text-right">Qty</th>
                  <th scope="col" className="px-3 py-2 text-right">Pagu</th>
                  <th scope="col" className="px-3 py-2 text-right">Harga tayang</th>
                  <th scope="col" className="px-3 py-2">Tautan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((it, idx) => (
                  <tr key={it.id ?? idx} className="align-top">
                    <td className="px-3 py-2.5 font-medium text-slate-800">{it.merek || "-"}</td>
                    <td className="px-3 py-2.5 text-slate-600">{it.subKategori || "-"}</td>
                    <td className="max-w-[22rem] px-3 py-2.5 text-slate-600">{it.spesifikasi || "-"}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-700 tabular-nums">
                      {it.qty ?? "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums">
                      {it.paguPerItem ? Number(it.paguPerItem).toLocaleString("id-ID") : "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums">
                      {it.hargaTayang ? Number(it.hargaTayang).toLocaleString("id-ID") : "-"}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-2">
                        {it.linkInaproc ? <ItemLink href={it.linkInaproc} label="Inaproc" /> : null}
                        {it.linkEcom ? <ItemLink href={it.linkEcom} label="E-Com" /> : null}
                        {!it.linkInaproc && !it.linkEcom ? <span className="text-slate-400">-</span> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </td>
    </tr>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</dt>
      <dd className="mt-1 text-slate-700">{children}</dd>
    </div>
  );
}

function ItemLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 font-semibold text-indigo-600 underline-offset-2 hover:underline"
    >
      {label}
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}
