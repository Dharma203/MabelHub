"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Plus, ShieldAlert } from "lucide-react";

import { DataGrid, type DataGridColumn, type DataGridSort } from "@/components/data-grid/data-grid";
import { DataGridToolbar } from "@/components/data-grid/data-grid-toolbar";
import { MultiFilterField } from "@/components/data-grid/filter-fields";
import { RowActions } from "@/components/data-grid/row-actions";
import { ContentCard } from "@/components/metronic/content-card";
import { Drawer } from "@/components/metronic/drawer";
import { PageHeader } from "@/components/metronic/page-header";
import ConfirmModal from "@/components/modals/ConfirmModal";
import { ProposalSummary } from "@/components/sales-proposal/proposal-summary";
import { useSession } from "@/components/session/SessionProvider";
import { Toast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { DataPagination } from "@/components/ui/data-pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { useFilterState } from "@/hooks/use-filter-state";
import { fmtDateTime } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { QUOTATION_COMPANIES } from "@/lib/quotation";
import {
  PROPOSAL_ROLES,
  SALES_PROPOSAL_SOURCE,
  proposalTotal,
  type ProposalSortKey,
  type SalesProposal,
} from "@/lib/sales-proposal";

type Row = { requestId: string; source: string; proposal: SalesProposal };
type Pagination = { page: number; pageSize: number; total: number; totalPages: number };
type FacetOptions = { pemohon: string[]; sales: string[] };
type Result = { key: string; rows: Row[]; pagination: Pagination; options: FacetOptions; error: string };

const EMPTY_PAGINATION: Pagination = { page: 1, pageSize: 25, total: 0, totalPages: 1 };
const EMPTY_OPTIONS: FacetOptions = { pemohon: [], sales: [] };
const EMPTY_FILTERS = { q: "", perusahaan: [] as string[], pemohon: [] as string[], sales: [] as string[] };
const DEFAULT_SORT: DataGridSort<ProposalSortKey> = { key: "updatedAt", dir: "desc" };
const COMPANY_OPTIONS = QUOTATION_COMPANIES.map((c) => ({ value: c.key, label: c.name }));

const editHref = (requestId: string) => `/usulan-sales/${encodeURIComponent(requestId)}`;
const companyName = (key: string) => QUOTATION_COMPANIES.find((c) => c.key === key)?.name ?? key;

export default function UsulanSalesPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const allowed = !!user && (PROPOSAL_ROLES as readonly string[]).includes(user.role);
  // Sales hanya melihat usulannya sendiri, jadi filter Sales dikunci ke namanya.
  const ownName = user?.role === "SALES" ? user.fullName || user.username : "";

  const [sort, setSort] = useState(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const filters = useFilterState(EMPTY_FILTERS, () => setPage(1));
  const { draft, applied, setFilter } = filters;

  const [detail, setDetail] = useState<Row | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [toast, setToast] = useState("");

  const requestKey = [page, pageSize, sort.key, sort.dir, JSON.stringify(applied), reloadKey].join("|");
  const loading = result?.key !== requestKey;
  const rows = result?.rows ?? [];
  const pagination = result?.pagination ?? EMPTY_PAGINATION;
  const error = loading ? "" : (result?.error ?? "");
  const options = result?.options ?? EMPTY_OPTIONS;

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      paginated: "1",
      page: String(page),
      pageSize: String(pageSize),
      sort: sort.key,
      dir: sort.dir,
    });
    if (applied.q) params.set("q", applied.q);
    for (const name of ["perusahaan", "pemohon", "sales"] as const) {
      for (const value of applied[name]) params.append(name, value);
    }

    fetch(`/api/e-procurement/proposals?${params}`, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.data) throw new Error(json.error || "Gagal memuat usulan sales");
        setResult({
          key: requestKey,
          rows: json.data,
          pagination: json.pagination,
          options: json.options ?? EMPTY_OPTIONS,
          error: "",
        });
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        const message = e instanceof Error ? e.message : "Gagal memuat usulan sales";
        setResult((prev) => ({
          key: requestKey,
          rows: [],
          pagination: EMPTY_PAGINATION,
          options: prev?.options ?? EMPTY_OPTIONS,
          error: message,
        }));
      });

    return () => controller.abort();
  }, [allowed, requestKey, page, pageSize, sort, applied]);

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const res = await fetch(`/api/e-procurement/proposals/${encodeURIComponent(deleteTarget.requestId)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menghapus usulan");
      setToast("Usulan dihapus");
      setReloadKey((k) => k + 1);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "Gagal menghapus usulan");
    } finally {
      setDeleteTarget(null);
      setDeleting(false);
    }
  }

  const columns: DataGridColumn<Row, ProposalSortKey>[] = [
    {
      id: "request",
      title: "No. Request",
      width: 220,
      sortKey: "requestId",
      colClassName: "w-auto md:w-(--col-w)",
      cell: (row) => (
        <>
          <button
            type="button"
            onClick={() => setDetail(row)}
            className="block max-w-full cursor-pointer truncate text-left font-semibold hover:underline"
            title={row.requestId}
          >
            {row.requestId}
          </button>
          <div className="truncate text-muted-foreground md:hidden">{row.proposal.pemohon}</div>
        </>
      ),
    },
    {
      id: "pemohon",
      title: "Pemohon",
      width: 150,
      sortKey: "pemohon",
      hideOnMobile: true,
      cellClassName: "truncate",
      cell: (row) => <span title={row.proposal.pemohon}>{row.proposal.pemohon}</span>,
    },
    {
      id: "perusahaan",
      title: "Perusahaan",
      width: 140,
      sortKey: "perusahaan",
      hideOnMobile: true,
      cellClassName: "truncate",
      cell: (row) => (
        <span title={companyName(row.proposal.perusahaan)}>{companyName(row.proposal.perusahaan)}</span>
      ),
    },
    {
      id: "sales",
      title: "Sales",
      width: 100,
      sortKey: "sales",
      hideOnMobile: true,
      cellClassName: "truncate",
      cell: (row) => <span title={row.proposal.sales.fullName}>{row.proposal.sales.fullName}</span>,
    },
    {
      id: "total",
      title: "Total",
      width: 115,
      sortKey: "total",
      align: "right",
      hideOnMobile: true,
      cellClassName: "truncate tabular-nums",
      cell: (row) => formatRupiah(proposalTotal(row.proposal.items)),
    },
    {
      id: "updatedAt",
      title: "Terakhir diubah",
      width: 140,
      sortKey: "updatedAt",
      hideOnMobile: true,
      cellClassName: "truncate tabular-nums",
      cell: (row) => fmtDateTime(String(row.proposal.updatedAt)),
    },
  ];

  if (sessionLoading) return null;
  if (!allowed) {
    return <EmptyState icon={ShieldAlert} title="Tidak ada akses" description="Halaman ini untuk Sales, Leader, dan Admin." />;
  }

  const addButton = (
    <Button asChild>
      <Link href="/usulan-sales/tambah">
        <Plus className="size-4" aria-hidden />
        Tambah Usulan
      </Link>
    </Button>
  );
  const filtered = filters.activeCount > 0 || applied.q !== "";

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6">
        <PageHeader title="Usulan Sales" description="Surat penawaran harga yang disusun Sales." actions={addButton} />

        {deleteError ? <ErrorNotice message={deleteError} /> : null}

        <ContentCard>
          <DataGridToolbar
            search={draft.q}
            onSearchChange={(q) => setFilter("q", q)}
            searchPlaceholder="Cari no. request, no. surat, pemohon, sales..."
            searchLabel="Cari usulan"
            onApply={filters.apply}
            onReset={filters.reset}
            activeCount={filters.activeCount}
            dirty={filters.dirty}
          >
            <MultiFilterField
              label="Perusahaan"
              options={COMPANY_OPTIONS}
              value={draft.perusahaan}
              onChange={(v) => setFilter("perusahaan", v)}
            />
            <MultiFilterField
              label="Pemohon"
              searchable
              options={options.pemohon}
              value={draft.pemohon}
              onChange={(v) => setFilter("pemohon", v)}
            />
            <MultiFilterField
              label="Sales"
              searchable
              disabled={!!ownName}
              options={ownName ? [ownName] : options.sales}
              value={ownName ? [ownName] : draft.sales}
              onChange={(v) => setFilter("sales", v)}
            />
          </DataGridToolbar>

          {error ? (
            <div className="p-4">
              <ErrorNotice message={error} onRetry={() => setReloadKey((k) => k + 1)} />
            </div>
          ) : null}

          <DataGrid
            columns={columns}
            rows={rows}
            rowKey={(row) => row.requestId}
            sort={sort}
            onSortChange={(next) => {
              setSort(next);
              setPage(1);
            }}
            loading={loading}
            empty={
              error ? null : (
                <EmptyState
                  title={filtered ? "Usulan tidak ditemukan" : "Belum ada usulan"}
                  description={filtered ? "Coba ubah kata kunci atau filter." : "Buat usulan pertama Anda."}
                  action={filtered ? null : addButton}
                />
              )
            }
            rowAction={{
              width: 52,
              cell: (row) => (
                <RowActions
                  label={row.requestId}
                  onView={() => setDetail(row)}
                  onEdit={() => router.push(editHref(row.requestId))}
                  onDelete={() => setDeleteTarget(row)}
                />
              ),
            }}
          />

          <DataPagination
            page={pagination.page}
            pageSize={pageSize}
            total={pagination.total}
            totalPages={pagination.totalPages}
            busy={loading}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </ContentCard>
      </div>

      {detail ? (
        <Drawer
          title="Detail Usulan"
          description={detail.requestId}
          className="sm:max-w-3xl"
          onClose={() => setDetail(null)}
          footer={
            <>
              <Button type="button" variant="outline" onClick={() => setDetail(null)}>
                Tutup
              </Button>
              <Button asChild>
                <Link href={editHref(detail.requestId)}>
                  <Pencil className="size-4" aria-hidden />
                  Ubah
                </Link>
              </Button>
            </>
          }
        >
          <ProposalSummary requestId={detail.requestId} proposal={detail.proposal} />
        </Drawer>
      ) : null}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Hapus usulan?"
        message={
          deleteTarget ? (
            <>
              Usulan <strong>{deleteTarget.proposal.noSurat}</strong> untuk{" "}
              <strong>{deleteTarget.proposal.pemohon}</strong> akan dihapus.
              {deleteTarget.source === SALES_PROPOSAL_SOURCE
                ? ""
                : ` Request ${deleteTarget.requestId} tetap ada.`}
            </>
          ) : (
            ""
          )
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      {toast ? <Toast message={toast} onDone={() => setToast("")} /> : null}
    </div>
  );
}
