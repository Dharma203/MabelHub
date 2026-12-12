"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2, ShieldAlert } from "lucide-react";

import { DataGrid, type DataGridColumn, type DataGridSort } from "@/components/data-grid/data-grid";
import { DataGridToolbar } from "@/components/data-grid/data-grid-toolbar";
import { DateRangeFilterField, MultiFilterField } from "@/components/data-grid/filter-fields";
import { ContentCard } from "@/components/metronic/content-card";
import { PageHeader } from "@/components/metronic/page-header";
import { useSession } from "@/components/session/SessionProvider";
import { Badge } from "@/components/ui/badge";
import { DataPagination } from "@/components/ui/data-pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { StatusBadge } from "@/components/ui/status-badge";
import { useFilterState } from "@/hooks/use-filter-state";
import { APPROVAL_ROLES } from "@/lib/approval-edit";
import { categoryProgress } from "@/lib/e-procurement-approval";
import { DEFAULT_SORT, TIPE_OPTIONS, type SortKey } from "@/lib/e-procurement-query";
import { LIST_STATUSES, finalStatusTone, normalizeStatus, statusTone } from "@/lib/e-procurement-status";
import { appendFilterParams } from "@/lib/filter-state";
import { fmtDate } from "@/lib/format-date";
import { SALES_PROPOSAL_SOURCE, type SalesProposal } from "@/lib/sales-proposal";

type ApprovalRow = {
  requestId: string;
  requestor: string;
  pemohon: string;
  segmen: string;
  lokasi: string;
  tanggalSubmit: string;
  statusUsulan?: string | null;
  statusAkhir?: string | null;
  categoryStatuses?: Record<string, string>;
  items?: { qty?: number | string }[];
  source?: string;
  usulanSales?: SalesProposal;
};

type Pagination = { page: number; pageSize: number; total: number; totalPages: number };

type FacetOptions = { pemohon: string[]; requestor: string[]; lokasi: string[]; statusAkhir: string[] };

type ListResponse = {
  data: ApprovalRow[];
  pagination: Pagination;
  options?: Partial<FacetOptions>;
};

type FilterState = {
  q: string;
  status: string[];
  statusAkhir: string[];
  tipe: string[];
  pemohon: string[];
  requestor: string[];
  lokasi: string[];
  dateFrom: string;
  dateTo: string;
};

const PAGE_SIZE = 25;
const EMPTY_PAGINATION: Pagination = { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1 };
const EMPTY_OPTIONS: FacetOptions = { pemohon: [], requestor: [], lokasi: [], statusAkhir: [] };
const EMPTY_FILTERS: FilterState = {
  q: "",
  status: [],
  statusAkhir: [],
  tipe: [],
  pemohon: [],
  requestor: [],
  lokasi: [],
  dateFrom: "",
  dateTo: "",
};

const detailHref = (requestId: string) => `/approval-eprocurement/${encodeURIComponent(requestId)}`;

/** Usulan tanpa request tidak punya `items`; barangnya ada di usulan sales. */
const rowItems = (row: ApprovalRow): NonNullable<ApprovalRow["items"]> =>
  row.items?.length ? row.items : (row.usulanSales?.items ?? []);

/** Kolom tanpa `sortKey` tidak bisa diurutkan (nilainya tidak didukung API). */
const COLUMNS: DataGridColumn<ApprovalRow, SortKey>[] = [
  {
    id: "request",
    title: "Request",
    width: 170,
    sortKey: "requestId",
    cellClassName: "truncate font-semibold",
    cell: (row) => (
      <Link href={detailHref(row.requestId)} className="hover:underline" title={row.requestId}>
        {row.requestId}
      </Link>
    ),
  },
  {
    id: "requestor",
    title: "Requestor",
    width: 110,
    sortKey: "requestor",
    cell: (row) => (
      <>
        <div className="truncate font-medium">{row.requestor || "-"}</div>
        <div className="truncate text-muted-foreground">{row.pemohon || "-"}</div>
      </>
    ),
  },
  {
    id: "tipe",
    title: "Tipe",
    width: 90,
    cell: (row) => (
      <Badge variant={row.usulanSales ? "info" : "secondary"} appearance="light" size="sm">
        {row.usulanSales ? "Usulan Sales" : "Request"}
      </Badge>
    ),
  },
  {
    id: "lokasi",
    title: "Lokasi",
    width: 140,
    sortKey: "lokasi",
    cellClassName: "truncate",
    cell: (row) => <span title={row.lokasi}>{row.lokasi || "-"}</span>,
  },
  {
    id: "barang",
    title: "Barang",
    width: 65,
    align: "right",
    cellClassName: "tabular-nums",
    cell: (row) => rowItems(row).length,
  },
  {
    id: "qty",
    title: "QTY",
    width: 60,
    align: "right",
    cellClassName: "tabular-nums",
    cell: (row) => rowItems(row).reduce((sum, it) => sum + (Number(it.qty) || 0), 0),
  },
  {
    id: "progres",
    title: "Progres kategori",
    width: 115,
    cell: (row) => {
      const progress = categoryProgress(row.categoryStatuses ?? {});
      if (progress.total === 0) return <span className="text-muted-foreground">-</span>;
      return (
        <div className="flex flex-col gap-0.5">
          <span className="tabular-nums">
            {progress.closed}/{progress.total} kategori selesai
          </span>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      );
    },
  },
  {
    id: "status",
    title: "Status",
    width: 75,
    sortKey: "statusUsulan",
    // Usulan tanpa request tidak masuk antrean Admin, jadi tidak punya status.
    cell: (row) =>
      row.source === SALES_PROPOSAL_SOURCE ? (
        <span className="text-muted-foreground">-</span>
      ) : (
        <StatusBadge tone={statusTone(row.statusUsulan)}>{normalizeStatus(row.statusUsulan)}</StatusBadge>
      ),
  },
  {
    id: "statusAkhir",
    title: "Status Akhir",
    width: 160,
    cell: (row) =>
      row.statusAkhir ? (
        <StatusBadge tone={finalStatusTone(row.statusAkhir)} className="max-w-full">
          <span className="truncate" title={row.statusAkhir}>
            {row.statusAkhir}
          </span>
        </StatusBadge>
      ) : (
        <span className="text-muted-foreground">-</span>
      ),
  },
  {
    id: "tanggal",
    title: "Tanggal masuk",
    width: 110,
    sortKey: "tanggalSubmit",
    cellClassName: "tabular-nums",
    cell: (row) => fmtDate(row.tanggalSubmit),
  },
];

type ListResult = {
  key: string;
  rows: ApprovalRow[];
  totals: Pagination;
  error: string | null;
};

export default function ApprovalEProcurementPage() {
  const { user, loading: sessionLoading } = useSession();
  const allowed = !!user && APPROVAL_ROLES.includes(user.role);

  const [options, setOptions] = useState<FacetOptions>(EMPTY_OPTIONS);
  const [sort, setSort] = useState<DataGridSort<SortKey>>(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<ListResult | null>(null);
  const filters = useFilterState(EMPTY_FILTERS, () => setPage(1));
  const { draft, applied, setFilter } = filters;

  const requestKey = [page, pageSize, sort.key, sort.dir, JSON.stringify(applied), reloadKey].join("|");
  const loading = result?.key !== requestKey;
  const rows = result?.rows ?? [];
  const totals = result?.totals ?? EMPTY_PAGINATION;
  const error = loading ? null : (result?.error ?? null);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      paginated: "1",
      includeProposals: "1",
      page: String(page),
      pageSize: String(pageSize),
      sort: sort.key,
      dir: sort.dir,
    });
    appendFilterParams(params, applied);

    fetch(`/api/e-procurement/requests?${params}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Gagal memuat request");
        return json as ListResponse;
      })
      .then((json) => {
        setResult({ key: requestKey, rows: json.data, totals: json.pagination, error: null });
        setPage(json.pagination.page);
        if (json.options) {
          setOptions({
            pemohon: json.options.pemohon ?? [],
            requestor: json.options.requestor ?? [],
            lokasi: json.options.lokasi ?? [],
            statusAkhir: json.options.statusAkhir ?? [],
          });
        }
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        const message = e instanceof Error ? e.message : "Gagal memuat request";
        setResult((prev) => ({
          key: requestKey,
          rows: [],
          totals: prev?.totals ?? EMPTY_PAGINATION,
          error: message,
        }));
      });

    return () => controller.abort();
  }, [allowed, requestKey, page, pageSize, sort, applied]);

  if (sessionLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Memuat sesi" />
      </div>
    );
  }

  if (!allowed) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Tidak punya akses"
        description="Halaman approval hanya untuk Superadmin, Admin, dan Leader."
      />
    );
  }

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6">
        <PageHeader
          title="Approval E-Procurement"
          description="Daftar request beserta progres setiap kategori barang, termasuk usulan sales."
        />

        <ContentCard>
          <DataGridToolbar
            search={draft.q}
            onSearchChange={(q) => setFilter("q", q)}
            searchPlaceholder="Cari ID request, requestor, atau lokasi..."
            searchLabel="Cari request"
            onApply={filters.apply}
            onReset={filters.reset}
            activeCount={filters.activeCount}
            dirty={filters.dirty}
          >
            <MultiFilterField
              label="Status"
              options={LIST_STATUSES}
              value={draft.status}
              onChange={(v) => setFilter("status", v)}
            />
            <MultiFilterField
              label="Status Akhir"
              options={options.statusAkhir}
              value={draft.statusAkhir}
              onChange={(v) => setFilter("statusAkhir", v)}
            />
            <MultiFilterField
              label="Tipe"
              options={TIPE_OPTIONS}
              value={draft.tipe}
              onChange={(v) => setFilter("tipe", v)}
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
            <DateRangeFilterField
              label="Tanggal masuk"
              from={draft.dateFrom}
              to={draft.dateTo}
              onFromChange={(v) => setFilter("dateFrom", v)}
              onToChange={(v) => setFilter("dateTo", v)}
            />
          </DataGridToolbar>

          {error ? (
            <div className="p-4">
              <ErrorNotice message={error} onRetry={() => setReloadKey((k) => k + 1)} />
            </div>
          ) : null}

          <DataGrid
            columns={COLUMNS}
            rows={rows}
            rowKey={(row) => row.requestId}
            sort={sort}
            onSortChange={(next) => {
              setSort(next);
              setPage(1);
            }}
            loading={loading}
            empty={error ? null : <EmptyState title="Tidak ada request" description="Coba ubah kata kunci atau filter." />}
            rowAction={{
              width: 44,
              cell: (row) => (
                <Link
                  href={detailHref(row.requestId)}
                  aria-label={`Buka detail ${row.requestId}`}
                  title="Buka detail"
                  className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              ),
            }}
          />

          <DataPagination
            page={totals.page}
            pageSize={pageSize}
            total={totals.total}
            totalPages={totals.totalPages}
            busy={loading}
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
