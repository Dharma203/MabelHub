"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Search, SlidersHorizontal, X } from "lucide-react";

import { useSession } from "@/components/session/SessionProvider";
import MultiSelectFilter from "@/components/ui/MultiSelectFilter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataPagination } from "@/components/ui/data-pagination";
import { DateField } from "@/components/ui/date-field";
import { ElapsedHours } from "@/components/ui/elapsed-hours";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { FilterField } from "@/components/ui/filter-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SortableHead } from "@/components/ui/sortable-head";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { formatSegmen } from "@/lib/segmen";
import { LIST_STATUSES, normalizeStatus, statusTone } from "@/lib/e-procurement-status";
import {
  DEFAULT_SORT,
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
  statusUsulan?: string | null;
  viewerStatus?: string | null;
  categoryStatuses?: Record<string, string>;
  openable?: boolean;
  statusAkhir?: string | null;
  draftingStartedAt?: string | Date | null;
  takenByAdminId?: string | null;
  takenByAdminName?: string | null;
  takenAt?: string | Date | null;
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
  status: string[];
  keterlambatan: "" | "normal" | "terlambat";
  dateFrom: string;
  dateTo: string;
};

/** Radix Select tidak menerima value kosong, jadi "semua" diberi sentinel. */
const ALL = "all";

const STATUS_OPTIONS = LIST_STATUSES.map((status) => ({
  value: status,
  label: status,
}));

const EMPTY_PAGINATION: Pagination = { page: 1, pageSize: 25, total: 0, totalPages: 1 };
const EMPTY_FILTERS: FilterState = {
  q: "",
  segmen: [],
  pemohon: [],
  requestor: [],
  lokasi: [],
  status: [],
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
    f.status.length +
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
    a.lokasi.join("\u0000") === b.lokasi.join("\u0000") &&
    a.status.join("\u0000") === b.status.join("\u0000")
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

  const [openingId, setOpeningId] = useState<string | null>(null);
  // Jam server dipakai untuk umur request supaya label tidak berubah antar-render.
  const [nowMs, setNowMs] = useState(0);

  const searchRef = useRef<HTMLInputElement>(null);
  const isAdmin =
    user?.role === "SUPERADMIN" ||
    user?.role === "ADMIN" ||
    user?.role === "ADMIN_SPECIALIST";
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
        for (const field of ["segmen", "pemohon", "requestor", "lokasi", "status"] as const) {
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
        : // Default arah: tanggal, angka, dan kolom terbuka mulai dari yang terbaru/terbesar.
          {
            key,
            dir:
              key === "tanggalSubmit" ||
              key === "deadlineUsulan" ||
              key === "totalQty" ||
              key === "itemCount" ||
              key === "draftingStartedAt"
                ? "desc"
                : "asc",
          },
    );
    setPage(1);
  };

  /**
   * Open = ambil request (bila belum dipegang) + status Drafting di server,
   * lalu buka halaman detail. Jam mulai drafting dicatat server pada open pertama.
   */
  async function handleOpen(requestId: string) {
    if (openingId) return;
    try {
      setError("");
      setOpeningId(requestId);
      const res = await fetch(
        `/api/e-procurement/requests/${encodeURIComponent(requestId)}/open`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: "{}",
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error ?? "Gagal membuka request");
      router.push(`/e-procurement-response/${encodeURIComponent(requestId)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuka request");
      setOpeningId(null);
    }
  }

  const segmenOptions = useMemo(
    () => options.segmen.map((v) => ({ value: v, label: formatSegmen(v) })),
    [options.segmen],
  );

  const filtersOpen = showFilters || activeCount > 0;

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Request E-Procurement
            </h1>
            <p className="mt-1.5 text-sm font-medium text-slate-500">
              Semua status: Masuk, Drafting, Done, Hold, dan Cancel. Tekan Open
              untuk mulai mengerjakan, Lihat untuk request yang sudah selesai.
            </p>
          </div>
          <Badge
            variant="outline"
            className="h-6 rounded-full border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 tabular-nums"
          >
            {pagination.total} request
          </Badge>
        </header>

        {error ? (
          <ErrorNotice
            className="mt-5"
            message={error}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        ) : null}

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Toolbar: pencarian cepat + panel filter */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 sm:p-4">
            <div className="relative min-w-0 flex-1 sm:max-w-md">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <Input
                ref={searchRef}
                type="search"
                value={draft.q}
                onChange={(e) => setDraft((d) => ({ ...d, q: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyFilters();
                }}
                placeholder="Cari request ID, requestor, pemohon, lokasi..."
                aria-label="Cari request"
                className="border-slate-200 bg-slate-50/70 pl-9 text-xs text-slate-800 placeholder:text-slate-500 focus-visible:bg-white sm:text-sm"
              />
              {draft.q ? (
                <button
                  type="button"
                  onClick={() => {
                    setDraft((d) => ({ ...d, q: "" }));
                    searchRef.current?.focus();
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              ) : null}
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              aria-controls="eproc-filters"
              className={cn(
                "border-slate-200 text-xs font-bold text-slate-700",
                filtersOpen && "border-primary/30 bg-primary/5 text-primary hover:bg-primary/10",
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
              Filter
              {activeCount ? (
                <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular-nums">
                  {activeCount}
                </span>
              ) : null}
            </Button>

            <Button
              type="button"
              onClick={applyFilters}
              disabled={!dirty}
              className="px-4 text-xs font-bold"
            >
              Terapkan
            </Button>

            {activeCount ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
                Hapus filter
              </Button>
            ) : null}
          </div>

          {showFilters ? (
            <div
              id="eproc-filters"
              className="relative z-20 grid gap-3 border-b border-slate-100 bg-slate-50/60 p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-3 xl:grid-cols-6"
            >
              <FilterField label="Segmen">
                <MultiSelectFilter
                  label="Segmen"
                  options={segmenOptions}
                  value={draft.segmen}
                  onChange={(segmen) => setDraft((d) => ({ ...d, segmen }))}
                />
              </FilterField>

              <FilterField label="Pemohon">
                <MultiSelectFilter
                  label="Pemohon"
                  options={options.pemohon.map((v) => ({ value: v, label: v }))}
                  value={draft.pemohon}
                  onChange={(pemohon) => setDraft((d) => ({ ...d, pemohon }))}
                />
              </FilterField>

              <FilterField label="Requestor">
                <MultiSelectFilter
                  label="Requestor"
                  options={options.requestor.map((v) => ({ value: v, label: v }))}
                  value={draft.requestor}
                  onChange={(requestor) => setDraft((d) => ({ ...d, requestor }))}
                />
              </FilterField>

              <FilterField label="Lokasi">
                <MultiSelectFilter
                  label="Lokasi"
                  options={options.lokasi.map((v) => ({ value: v, label: v }))}
                  value={draft.lokasi}
                  onChange={(lokasi) => setDraft((d) => ({ ...d, lokasi }))}
                />
              </FilterField>

              <FilterField label="Status">
                <MultiSelectFilter
                  label="Status"
                  options={STATUS_OPTIONS}
                  value={draft.status}
                  onChange={(status) => setDraft((d) => ({ ...d, status }))}
                />
              </FilterField>

              <FilterField label="Umur request">
                <Select
                  value={draft.keterlambatan || ALL}
                  onValueChange={(v) =>
                    setDraft((d) => ({
                      ...d,
                      keterlambatan: v === ALL ? "" : (v as FilterState["keterlambatan"]),
                    }))
                  }
                >
                  <SelectTrigger
                    aria-label="Filter umur request"
                    className="w-full rounded-md border-slate-200 bg-white text-xs font-semibold text-slate-700"
                  >
                    <SelectValue placeholder="Semua umur" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Semua umur</SelectItem>
                    <SelectItem value="normal">Belum 3 hari</SelectItem>
                    <SelectItem value="terlambat">Lewat 3 hari</SelectItem>
                  </SelectContent>
                </Select>
              </FilterField>

              <FilterField label="Tanggal masuk" className="sm:col-span-2">
                <div className="flex items-center gap-1.5">
                  <div className="min-w-0 flex-1">
                    <DateField
                      value={draft.dateFrom}
                      max={draft.dateTo || undefined}
                      onChange={(dateFrom) => setDraft((d) => ({ ...d, dateFrom }))}
                      ariaLabel="Tanggal masuk dari"
                    />
                  </div>
                  <span className="text-xs text-slate-400">–</span>
                  <div className="min-w-0 flex-1">
                    <DateField
                      value={draft.dateTo}
                      min={draft.dateFrom || undefined}
                      onChange={(dateTo) => setDraft((d) => ({ ...d, dateTo }))}
                      ariaLabel="Tanggal masuk sampai"
                    />
                  </div>
                </div>
              </FilterField>
            </div>
          ) : null}

          {/* Kolom banyak: di bawah 1200px tabel digeser horizontal, bukan dipaksa muat. */}
          <Table className="table-fixed border-collapse md:min-w-[1200px]">
            <colgroup>
              <col className="w-auto md:w-[15%]" />
              <col className="hidden w-[8%] md:table-column" />
              <col className="hidden w-[10%] md:table-column" />
              <col className="hidden w-[11%] md:table-column" />
              <col className="hidden w-[9%] md:table-column" />
              <col className="hidden w-[10%] md:table-column" />
              <col className="hidden w-[6%] md:table-column" />
              <col className="hidden w-[6%] md:table-column" />
              <col className="w-[76px] sm:w-[16%] md:w-[8%]" />
              <col className="hidden w-[7%] md:table-column" />
              <col className="hidden w-[7%] md:table-column" />
              <col className="w-[92px]" />
            </colgroup>
            <TableHeader>
              <TableRow className="border-b border-slate-200 bg-slate-50/80 hover:bg-slate-50/80">
                <SortableHead label="Request ID" sortKey="requestId" sort={sort} onSort={toggleSort} />
                <SortableHead
                  label="Status"
                  sortKey="statusUsulan"
                  sort={sort}
                  onSort={toggleSort}
                  className="hidden md:table-cell"
                />
                <SortableHead
                  label="Requestor"
                  sortKey="requestor"
                  sort={sort}
                  onSort={toggleSort}
                  className="hidden md:table-cell"
                />
                <SortableHead
                  label="Pemohon"
                  sortKey="pemohon"
                  sort={sort}
                  onSort={toggleSort}
                  className="hidden md:table-cell"
                />
                <SortableHead
                  label="Segmen"
                  sortKey="segmen"
                  sort={sort}
                  onSort={toggleSort}
                  className="hidden md:table-cell"
                />
                <SortableHead
                  label="Lokasi"
                  sortKey="lokasi"
                  sort={sort}
                  onSort={toggleSort}
                  className="hidden md:table-cell"
                />
                <SortableHead
                  label="Barang"
                  sortKey="itemCount"
                  sort={sort}
                  onSort={toggleSort}
                  align="right"
                  className="hidden md:table-cell"
                />
                <SortableHead
                  label="Qty"
                  sortKey="totalQty"
                  sort={sort}
                  onSort={toggleSort}
                  align="right"
                  className="hidden md:table-cell"
                />
                <SortableHead
                  label="Tgl masuk"
                  sortKey="tanggalSubmit"
                  sort={sort}
                  onSort={toggleSort}
                />
                <SortableHead
                  label="Deadline"
                  sortKey="deadlineUsulan"
                  sort={sort}
                  onSort={toggleSort}
                  className="hidden md:table-cell"
                />
                <SortableHead
                  label="Terbuka"
                  sortKey="draftingStartedAt"
                  sort={sort}
                  onSort={toggleSort}
                  align="right"
                  className="hidden md:table-cell"
                />
                <TableHead
                  scope="col"
                  className="h-auto px-3 py-2.5 text-right text-[11px] font-bold tracking-wider whitespace-nowrap text-slate-500 uppercase sm:pr-6"
                >
                  Aksi
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody className="divide-y divide-slate-100">
              {loading ? (
                <SkeletonRows />
              ) : rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={12} className="p-0 whitespace-normal">
                    <EmptyState
                      title={activeCount ? "Tidak ada request yang cocok" : "Antrean kosong"}
                      description={
                        activeCount
                          ? "Longgarkan pencarian atau filter untuk melihat request lain."
                          : "Tidak ada request Masuk, Drafting, Done, Hold, atau Cancel. Request baru muncul di sini saat sales mengirim."
                      }
                      action={
                        activeCount ? (
                          <Button type="button" size="sm" onClick={resetFilters}>
                            Hapus filter
                          </Button>
                        ) : null
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <Row
                    key={r.requestId}
                    row={r}
                    isOpening={openingId === r.requestId}
                    onOpen={() => handleOpen(r.requestId)}
                    nowMs={nowMs}
                  />
                ))
              )}
            </TableBody>
          </Table>

          <DataPagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={pagination.total}
            totalPages={pagination.totalPages}
            busy={refreshing}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </section>
      </div>
    </div>
  );
}

function SkeletonRows() {
  const widths = [
    { w: 130 },
    { w: 54, md: true },
    { w: 90, md: true },
    { w: 90, md: true },
    { w: 80, md: true },
    { w: 80, md: true },
    { w: 24, md: true },
    { w: 24, md: true },
    { w: 70 },
    { w: 70, md: true },
    { w: 46, md: true },
    { w: 40 },
  ];
  return (
    <>
      {Array.from({ length: 6 }).map((_, i) => (
        <TableRow key={i} aria-hidden className="animate-pulse hover:bg-transparent">
          {widths.map(({ w, md }, j) => (
            <TableCell key={j} className={cn("px-3 py-2.5", md && "hidden md:table-cell")}>
              <div className="h-3 rounded bg-slate-100" style={{ width: w }} />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

function CategoryBadges({
  categories,
  status,
}: {
  categories: Array<[string, string]>;
  status: string;
}) {
  if (categories.length === 0) {
    return <StatusBadge tone={statusTone(status)}>{status}</StatusBadge>;
  }
  return (
    <div className="flex max-w-40 flex-wrap gap-1">
      {categories.map(([g, s]) => (
        <StatusBadge key={g} tone={statusTone(s)}>
          {normalizeStatus(s)}
        </StatusBadge>
      ))}
    </div>
  );
}

function Row({
  row,
  isOpening,
  onOpen,
  nowMs,
}: {
  row: EProcRow;
  isOpening: boolean;
  onOpen: () => void;
  nowMs: number;
}) {
  const items = row.items ?? [];
  const totalQty = items.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
  const categories = Object.entries(row.categoryStatuses ?? {});
  const status = normalizeStatus(row.viewerStatus ?? row.statusUsulan);
  const startedAt = row.draftingStartedAt ?? null;

  return (
    <TableRow className="align-top hover:bg-slate-50/80">
      <TableCell className="px-3 py-2.5">
        <div className="truncate font-semibold text-slate-800 tabular-nums" title={row.requestId}>
          {row.requestId}
        </div>
        <div className="mt-1 md:hidden">
          <CategoryBadges categories={categories} status={status} />
        </div>
        {/* Di layar sempit kolom lain disembunyikan, jadi ringkasannya ikut di sini. */}
        <div className="mt-1 space-y-0.5 text-[11px] leading-snug text-slate-600 md:hidden">
          <div className="truncate font-medium text-slate-800">
            {row.requestor || "-"} · {row.pemohon || "-"}
          </div>
          <div className="truncate">
            {formatSegmen(row.segmen)}
            {row.lokasi ? ` · ${row.lokasi}` : ""}
          </div>
          {startedAt ? (
            <div className="truncate font-medium text-indigo-700">
              Terbuka <ElapsedHours start={startedAt} nowMs={nowMs} />
            </div>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="hidden px-3 py-2.5 md:table-cell">
        <CategoryBadges categories={categories} status={status} />
      </TableCell>
      <TableCell className="hidden px-3 py-2.5 md:table-cell">
        <div className="truncate font-medium text-slate-800" title={row.requestor}>
          {row.requestor || "-"}
        </div>
      </TableCell>
      <TableCell className="hidden px-3 py-2.5 md:table-cell">
        <div className="truncate text-slate-600" title={row.pemohon}>
          {row.pemohon || "-"}
        </div>
      </TableCell>
      <TableCell className="hidden px-3 py-2.5 md:table-cell">
        <div className="truncate text-slate-600" title={formatSegmen(row.segmen)}>
          {formatSegmen(row.segmen)}
        </div>
      </TableCell>
      <TableCell className="hidden px-3 py-2.5 md:table-cell">
        <div className="truncate text-slate-600" title={row.lokasi}>
          {row.lokasi || "-"}
        </div>
      </TableCell>
      <TableCell className="hidden px-3 py-2.5 text-right font-medium text-slate-700 tabular-nums md:table-cell">
        {items.length}
      </TableCell>
      <TableCell className="hidden px-3 py-2.5 text-right font-semibold text-slate-700 tabular-nums md:table-cell">
        {totalQty}
      </TableCell>
      <TableCell className="px-3 py-2.5">
        <div className="truncate font-medium text-slate-700">
          {umurMasuk(row.tanggalSubmit, nowMs)}
        </div>
        <div className="text-[11px] text-slate-500 tabular-nums">
          {fmtDateTime(row.tanggalSubmit)}
        </div>
      </TableCell>
      <TableCell className="hidden px-3 py-2.5 whitespace-nowrap font-medium text-slate-700 tabular-nums md:table-cell">
        {fmtDate(row.deadlineUsulan)}
      </TableCell>
      <TableCell className="hidden px-3 py-2.5 text-right whitespace-nowrap tabular-nums md:table-cell">
        <ElapsedHours
          start={startedAt}
          nowMs={nowMs}
          className={startedAt ? "font-semibold text-indigo-700" : undefined}
        />
      </TableCell>
      <TableCell className="px-3 py-2.5 pr-4 text-right whitespace-nowrap sm:pr-6">
        {!row.openable ? (
          <Button
            variant="outline"
            size="sm"
            asChild
            className="shrink-0 border-slate-200 text-xs font-bold text-slate-700"
          >
            <Link href={`/e-procurement-response/${encodeURIComponent(row.requestId)}`}>
              Lihat
            </Link>
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            disabled={isOpening}
            onClick={onOpen}
            aria-label={`Open request ${row.requestId}`}
            className="shrink-0 text-xs font-bold"
          >
            {isOpening ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
            {isOpening ? "Membuka..." : "Open"}
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}
