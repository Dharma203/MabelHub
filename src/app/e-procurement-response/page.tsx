"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { DataGrid, type DataGridColumn, type DataGridSort } from "@/components/data-grid/data-grid";
import { DataGridToolbar } from "@/components/data-grid/data-grid-toolbar";
import {
  DateRangeFilterField,
  MultiFilterField,
  SelectFilterField,
} from "@/components/data-grid/filter-fields";
import { ContentCard } from "@/components/metronic/content-card";
import { PageHeader } from "@/components/metronic/page-header";
import { useSession } from "@/components/session/SessionProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataPagination } from "@/components/ui/data-pagination";
import { ElapsedHours } from "@/components/ui/elapsed-hours";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { StatusBadge } from "@/components/ui/status-badge";
import { useFilterState } from "@/hooks/use-filter-state";
import { DEFAULT_SORT, type SortKey } from "@/lib/e-procurement-query";
import { LIST_STATUSES, normalizeStatus, statusTone } from "@/lib/e-procurement-status";
import { appendFilterParams } from "@/lib/filter-state";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { formatSegmen } from "@/lib/segmen";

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

type FilterState = {
  q: string;
  segmen: string[];
  pemohon: string[];
  requestor: string[];
  lokasi: string[];
  status: string[];
  keterlambatan: string;
  dateFrom: string;
  dateTo: string;
};

const AGE_OPTIONS = [
  { value: "normal", label: "Belum 3 hari" },
  { value: "terlambat", label: "Lewat 3 hari" },
];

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

export default function EProcurementResponsePage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();

  const [sort, setSort] = useState<DataGridSort<SortKey>>(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const filters = useFilterState<FilterState>(EMPTY_FILTERS, () => setPage(1));
  const { draft, applied, setFilter } = filters;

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

  const isAdmin =
    user?.role === "SUPERADMIN" ||
    user?.role === "ADMIN" ||
    user?.role === "ADMIN_SPECIALIST";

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
        appendFilterParams(params, applied);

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

  const columns = buildColumns(nowMs);

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6">
        <PageHeader
          title="Request E-Procurement"
          description="Semua status: Masuk, Drafting, Done, Hold, dan Cancel. Tekan Open untuk mulai mengerjakan, Lihat untuk request yang sudah selesai."
          actions={
            <Badge variant="outline" className="h-6 rounded-full px-3 text-xs font-medium tabular-nums">
              {pagination.total} request
            </Badge>
          }
        />

        {error ? (
          <ErrorNotice
            className="mt-5"
            message={error}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        ) : null}

        <ContentCard className="mt-5">
          <DataGridToolbar
            search={draft.q}
            onSearchChange={(q) => setFilter("q", q)}
            searchPlaceholder="Cari request ID, requestor, pemohon, lokasi..."
            searchLabel="Cari request"
            onApply={filters.apply}
            onReset={filters.reset}
            activeCount={filters.activeCount}
            dirty={filters.dirty}
          >
            <MultiFilterField
              label="Segmen"
              options={options.segmen.map((v) => ({ value: v, label: formatSegmen(v) }))}
              value={draft.segmen}
              onChange={(v) => setFilter("segmen", v)}
            />
            <MultiFilterField
              label="Pemohon"
              options={options.pemohon}
              value={draft.pemohon}
              onChange={(v) => setFilter("pemohon", v)}
            />
            <MultiFilterField
              label="Requestor"
              options={options.requestor}
              value={draft.requestor}
              onChange={(v) => setFilter("requestor", v)}
            />
            <MultiFilterField
              label="Lokasi"
              options={options.lokasi}
              value={draft.lokasi}
              onChange={(v) => setFilter("lokasi", v)}
            />
            <MultiFilterField
              label="Status"
              options={LIST_STATUSES}
              value={draft.status}
              onChange={(v) => setFilter("status", v)}
            />
            <SelectFilterField
              label="Umur request"
              allLabel="Semua umur"
              options={AGE_OPTIONS}
              value={draft.keterlambatan}
              onChange={(v) => setFilter("keterlambatan", v)}
            />
            <DateRangeFilterField
              label="Tanggal masuk"
              from={draft.dateFrom}
              to={draft.dateTo}
              onFromChange={(v) => setFilter("dateFrom", v)}
              onToChange={(v) => setFilter("dateTo", v)}
            />
          </DataGridToolbar>

          <DataGrid
            columns={columns}
            rows={rows}
            rowKey={(r) => r.requestId}
            sort={sort}
            onSortChange={(next) => {
              setSort(next);
              setPage(1);
            }}
            loading={loading}
            empty={
              <EmptyState
                title={filters.activeCount ? "Tidak ada request yang cocok" : "Antrean kosong"}
                description={
                  filters.activeCount
                    ? "Longgarkan pencarian atau filter untuk melihat request lain."
                    : "Tidak ada request Masuk, Drafting, Done, Hold, atau Cancel. Request baru muncul di sini saat sales mengirim."
                }
                action={
                  filters.activeCount ? (
                    <Button type="button" size="sm" onClick={filters.reset}>
                      Hapus filter
                    </Button>
                  ) : null
                }
              />
            }
            rowAction={{
              title: "Aksi",
              width: 104,
              cell: (r) => (
                <RowAction row={r} isOpening={openingId === r.requestId} onOpen={() => handleOpen(r.requestId)} />
              ),
            }}
          />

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
        </ContentCard>
      </div>
    </div>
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

const rowStatus = (row: EProcRow) => normalizeStatus(row.viewerStatus ?? row.statusUsulan);
const categoriesOf = (row: EProcRow) => Object.entries(row.categoryStatuses ?? {});
const truncated = (text: string, className = "text-slate-600") => (
  <div className={`truncate ${className}`} title={text}>
    {text || "-"}
  </div>
);

/** Di ponsel hanya Request ID, Tgl masuk, dan aksi yang tampil. */
function buildColumns(nowMs: number): DataGridColumn<EProcRow, SortKey>[] {
  return [
    {
      id: "requestId",
      title: "Request ID",
      width: 190,
      sortKey: "requestId",
      colClassName: "w-auto md:w-(--col-w)",
      cell: (row) => {
        const startedAt = row.draftingStartedAt ?? null;
        return (
          <>
            <div className="truncate font-semibold text-slate-800 tabular-nums" title={row.requestId}>
              {row.requestId}
            </div>
            <div className="mt-1 md:hidden">
              <CategoryBadges categories={categoriesOf(row)} status={rowStatus(row)} />
            </div>
            {/* Di layar sempit kolom lain disembunyikan, jadi ringkasannya ikut di sini. */}
            <div className="mt-1 space-y-0.5 leading-snug text-slate-600 md:hidden">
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
          </>
        );
      },
    },
    {
      id: "status",
      title: "Status",
      width: 95,
      sortKey: "statusUsulan",
      hideOnMobile: true,
      cell: (row) => <CategoryBadges categories={categoriesOf(row)} status={rowStatus(row)} />,
    },
    {
      id: "requestor",
      title: "Requestor",
      width: 120,
      sortKey: "requestor",
      hideOnMobile: true,
      cell: (row) => truncated(row.requestor, "font-medium text-slate-800"),
    },
    {
      id: "pemohon",
      title: "Pemohon",
      width: 120,
      sortKey: "pemohon",
      hideOnMobile: true,
      cell: (row) => truncated(row.pemohon),
    },
    {
      id: "segmen",
      title: "Segmen",
      width: 105,
      sortKey: "segmen",
      hideOnMobile: true,
      cell: (row) => truncated(formatSegmen(row.segmen)),
    },
    {
      id: "lokasi",
      title: "Lokasi",
      width: 110,
      sortKey: "lokasi",
      hideOnMobile: true,
      cell: (row) => truncated(row.lokasi),
    },
    {
      id: "itemCount",
      title: "Barang",
      width: 95,
      sortKey: "itemCount",
      align: "right",
      hideOnMobile: true,
      cellClassName: "font-medium text-slate-700 tabular-nums",
      cell: (row) => row.items?.length ?? 0,
    },
    {
      id: "totalQty",
      title: "Qty",
      width: 75,
      sortKey: "totalQty",
      align: "right",
      hideOnMobile: true,
      cellClassName: "font-semibold text-slate-700 tabular-nums",
      cell: (row) => (row.items ?? []).reduce((acc, it) => acc + (Number(it.qty) || 0), 0),
    },
    {
      id: "tanggalSubmit",
      title: "Tgl masuk",
      width: 130,
      sortKey: "tanggalSubmit",
      colClassName: "w-[112px] md:w-(--col-w)",
      cell: (row) => (
        <>
          <div className="truncate font-medium text-slate-700">{umurMasuk(row.tanggalSubmit, nowMs)}</div>
          <div className="text-slate-500 tabular-nums">{fmtDateTime(row.tanggalSubmit)}</div>
        </>
      ),
    },
    {
      id: "deadline",
      title: "Deadline",
      width: 110,
      sortKey: "deadlineUsulan",
      hideOnMobile: true,
      cellClassName: "whitespace-nowrap font-medium text-slate-700 tabular-nums",
      cell: (row) => fmtDate(row.deadlineUsulan),
    },
    {
      id: "terbuka",
      title: "Terbuka",
      width: 100,
      sortKey: "draftingStartedAt",
      align: "right",
      hideOnMobile: true,
      cellClassName: "whitespace-nowrap tabular-nums",
      cell: (row) => (
        <ElapsedHours
          start={row.draftingStartedAt ?? null}
          nowMs={nowMs}
          className={row.draftingStartedAt ? "font-semibold text-indigo-700" : undefined}
        />
      ),
    },
  ];
}

function RowAction({ row, isOpening, onOpen }: { row: EProcRow; isOpening: boolean; onOpen: () => void }) {
  if (!row.openable) {
    return (
      <Button variant="outline" size="sm" asChild className="h-7 shrink-0 border-slate-200 text-xs font-bold text-slate-700">
        <Link href={`/e-procurement-response/${encodeURIComponent(row.requestId)}`}>Lihat</Link>
      </Button>
    );
  }
  return (
    <Button
      type="button"
      size="sm"
      disabled={isOpening}
      onClick={onOpen}
      aria-label={`Open request ${row.requestId}`}
      className="h-7 shrink-0 text-xs font-bold"
    >
      {isOpening ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
      {isOpening ? "Membuka..." : "Open"}
    </Button>
  );
}
