"use client";

import { hasSuperView } from "@/lib/roles";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Download, Loader2, Pencil, Plus, Upload, X } from "lucide-react";
import { Switch } from "radix-ui";

import { DataGrid, type DataGridColumn, type DataGridSort } from "@/components/data-grid/data-grid";
import { DataGridToolbar } from "@/components/data-grid/data-grid-toolbar";
import { SelectFilterField } from "@/components/data-grid/filter-fields";
import { RowActions } from "@/components/data-grid/row-actions";
import { ContentCard } from "@/components/metronic/content-card";
import { Drawer, DrawerFormRow, DrawerRow, DrawerSection } from "@/components/metronic/drawer";
import { PageHeader } from "@/components/metronic/page-header";
import ConfirmModal from "@/components/modals/ConfirmModal";
import { useSession } from "@/components/session/SessionProvider";
import { Toast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { DataPagination } from "@/components/ui/data-pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { useFilterState } from "@/hooks/use-filter-state";
import { fmtDateTime } from "@/lib/format-date";
import { isRecord } from "@/lib/json";
import { SUPPLIER_KATEGORI, SUPPLIER_SUMBER, type SupplierFields, type SupplierSortKey } from "@/lib/supplier";
import { downloadSupplierTemplate, parseSupplierExcelFile } from "@/lib/supplier-excel";
import { cn } from "@/lib/utils";

type UserRef = { _id?: string; name?: string };

type SupplierRow = {
  _id: string;
  perusahaan: string;
  name: string;
  tahun: string;
  sumber: string | null;
  link_sumber: string | null;
  kategori: string | null;
  pic_name: string | null;
  no_telepon: string | null;
  alamat: string | null;
  is_top: boolean;
  tahun_top: string | null;
  created_at?: string;
  created_by?: UserRef;
  updated_at?: string;
  updated_by?: UserRef;
};

type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

type DrawerMode = "create" | "edit" | "detail";

type DrawerState = { mode: DrawerMode; row: SupplierRow | null };

type ImportSummary = {
  inserted: number;
  updated: number;
  failed: number;
  errors: string[];
};

const EMPTY_PAGINATION: Pagination = {
  page: 1,
  pageSize: 25,
  total: 0,
  totalPages: 1,
};

const EMPTY_FILTERS = { q: "", perusahaan: "" };
const DEFAULT_SORT: DataGridSort<SupplierSortKey> = { key: "created_at", dir: "desc" };
const TOP_TONE = "border-emerald-200 bg-emerald-50 text-emerald-700";

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function optionalText(value: unknown): string | null {
  const value_ = text(value);
  return value_ === "" ? null : value_;
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function userRef(value: unknown): UserRef | undefined {
  if (!isRecord(value)) return undefined;
  return { _id: text(value._id), name: text(value.name) };
}

function supplierRow(value: unknown): SupplierRow | null {
  if (!isRecord(value) || typeof value._id !== "string") return null;
  return {
    _id: value._id,
    perusahaan: text(value.perusahaan),
    name: text(value.name),
    tahun: text(value.tahun),
    sumber: optionalText(value.sumber),
    link_sumber: optionalText(value.link_sumber),
    kategori: optionalText(value.kategori),
    pic_name: optionalText(value.pic_name),
    no_telepon: optionalText(value.no_telepon),
    alamat: optionalText(value.alamat),
    is_top: value.is_top === true,
    tahun_top: optionalText(value.tahun_top),
    created_at: optionalText(value.created_at) ?? undefined,
    created_by: userRef(value.created_by),
    updated_at: optionalText(value.updated_at) ?? undefined,
    updated_by: userRef(value.updated_by),
  };
}

function readListResponse(json: unknown): {
  rows: SupplierRow[];
  pagination: Pagination;
} {
  if (!isRecord(json) || !Array.isArray(json.data) || !isRecord(json.pagination)) {
    throw new Error("Respons server tidak dikenali");
  }
  const p = json.pagination;
  return {
    rows: json.data
      .map(supplierRow)
      .filter((row): row is SupplierRow => row !== null),
    pagination: {
      page: numberValue(p.page, 1),
      pageSize: numberValue(p.pageSize, 25),
      total: numberValue(p.total, 0),
      totalPages: numberValue(p.totalPages, 1),
    },
  };
}

function apiError(json: unknown, fallback: string): string {
  if (
    isRecord(json) &&
    typeof json.error === "string" &&
    json.error.length > 0
  ) {
    return json.error;
  }
  return fallback;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function readPerusahaanOptions(json: unknown): string[] {
  if (!isRecord(json) || !isRecord(json.data)) return [];
  const list = json.data.perusahaan;
  if (!Array.isArray(list)) return [];
  return list
    .filter((item): item is string => typeof item === "string" && item.trim() !== "")
    .map((item) => item.trim())
    .sort();
}

function readImportSummary(json: unknown): ImportSummary {
  if (!isRecord(json)) {
    return { inserted: 0, updated: 0, failed: 0, errors: [] };
  }
  const errors = Array.isArray(json.errors)
    ? json.errors
        .map((item) =>
          isRecord(item)
            ? `Baris ${numberValue(item.row, 0)}: ${text(item.error)}`
            : text(item),
        )
        .filter((item) => item !== "")
    : [];
  return {
    inserted: numberValue(json.inserted, 0),
    updated: numberValue(json.updated, 0),
    failed: numberValue(json.failed, 0),
    errors,
  };
}

type FormState = {
  perusahaan: string;
  name: string;
  tahun: string;
  sumber: string;
  link_sumber: string;
  kategori: string;
  pic_name: string;
  no_telepon: string;
  alamat: string;
  is_top: boolean;
  tahun_top: string;
};

function toFormState(row: SupplierRow | null): FormState {
  return {
    perusahaan: row?.perusahaan ?? "",
    name: row?.name ?? "",
    tahun: row?.tahun ?? "",
    sumber: row?.sumber ?? "",
    link_sumber: row?.link_sumber ?? "",
    kategori: row?.kategori ?? "",
    pic_name: row?.pic_name ?? "",
    no_telepon: row?.no_telepon ?? "",
    alamat: row?.alamat ?? "",
    is_top: row?.is_top ?? false,
    tahun_top: row?.tahun_top ?? "",
  };
}

function toPayload(form: FormState): SupplierFields {
  return {
    perusahaan: form.perusahaan.trim(),
    name: form.name.trim(),
    tahun: form.tahun.trim(),
    sumber: form.sumber.trim() || null,
    link_sumber: form.link_sumber.trim() || null,
    kategori: form.kategori || null,
    pic_name: form.pic_name.trim() || null,
    no_telepon: form.no_telepon.trim() || null,
    alamat: form.alamat.trim() || null,
    is_top: form.is_top,
    tahun_top: form.is_top ? form.tahun_top.trim() || null : null,
  };
}

export default function SupplierPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const authorized = hasSuperView(user?.role);

  const [rows, setRows] = useState<SupplierRow[]>([]);
  const [pagination, setPagination] = useState<Pagination>(EMPTY_PAGINATION);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [sort, setSort] = useState(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const filters = useFilterState(EMPTY_FILTERS, () => setPage(1));
  const { draft, applied, setFilter } = filters;

  const [perusahaanOptions, setPerusahaanOptions] = useState<string[]>([]);
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SupplierRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) {
      router.replace("/");
      return;
    }
    if (!hasSuperView(user.role)) router.replace("/dashboard");
  }, [sessionLoading, user, router]);

  // Opsi perusahaan berasal dari parameter pusat, sama dengan halaman lain.
  useEffect(() => {
    let active = true;
    fetch("/api/parameters", { cache: "no-store", credentials: "include" })
      .then((res) => res.json().catch(() => null))
      .then((json: unknown) => {
        if (active) setPerusahaanOptions(readPerusahaanOptions(json));
      })
      .catch(() => {
        if (active) setPerusahaanOptions([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const requestKey = `${applied.q}|${applied.perusahaan}|${sort.key}|${sort.dir}|${page}|${pageSize}|${reloadKey}`;
  const [loadingKey, setLoadingKey] = useState(requestKey);
  if (loadingKey !== requestKey) {
    setLoadingKey(requestKey);
    setLoading(true);
    setError("");
  }

  useEffect(() => {
    if (!authorized) return;
    const controller = new AbortController();

    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sort: sort.key,
      dir: sort.dir,
    });
    if (applied.q) params.set("q", applied.q);
    if (applied.perusahaan) params.set("perusahaan", applied.perusahaan);

    fetch(`/api/supplier?${params.toString()}`, {
      cache: "no-store",
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (res) => {
        const json: unknown = await res.json().catch(() => null);
        if (!res.ok) throw new Error(apiError(json, "Gagal mengambil data supplier"));
        return readListResponse(json);
      })
      .then((result) => {
        if (controller.signal.aborted) return;
        setRows(result.rows);
        setPagination(result.pagination);
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) {
          setError(err instanceof Error ? err.message : "Gagal mengambil data supplier");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [authorized, applied, sort, page, pageSize, reloadKey]);

  const filterOptions = useMemo(
    () => perusahaanOptions.map((item) => ({ value: item, label: item })),
    [perusahaanOptions],
  );

  async function handleImportFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setImporting(true);
    setError("");
    setImportSummary(null);

    try {
      const parsed = await parseSupplierExcelFile(file);
      if (parsed.errors.length > 0) {
        setImportSummary({
          inserted: 0,
          updated: 0,
          failed: parsed.errors.length,
          errors: parsed.errors.slice(0, 20),
        });
        return;
      }
      if (parsed.items.length === 0) {
        setImportSummary({
          inserted: 0,
          updated: 0,
          failed: 0,
          errors: ["File tidak berisi baris data."],
        });
        return;
      }

      const res = await fetch("/api/supplier/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ items: parsed.items }),
      });
      const json: unknown = await res.json().catch(() => null);
      if (!res.ok) throw new Error(apiError(json, "Gagal mengimpor supplier"));

      const result = readImportSummary(json);
      setImportSummary({ ...result, errors: result.errors.slice(0, 20) });
      setReloadKey((key) => key + 1);
    } catch (err: unknown) {
      setImportSummary({
        inserted: 0,
        updated: 0,
        failed: 0,
        errors: [err instanceof Error ? err.message : "Gagal mengimpor supplier"],
      });
    } finally {
      setImporting(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/supplier/${deleteTarget._id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const json: unknown = await res.json().catch(() => null);
      if (!res.ok) throw new Error(apiError(json, "Gagal menghapus supplier"));
      setDeleteTarget(null);
      setToast("Supplier dihapus");
      setReloadKey((key) => key + 1);
    } catch (err: unknown) {
      setDeleteTarget(null);
      setError(err instanceof Error ? err.message : "Gagal menghapus supplier");
    } finally {
      setDeleting(false);
    }
  }

  const filtered = applied.q !== "" || applied.perusahaan !== "";

  const columns: DataGridColumn<SupplierRow, SupplierSortKey>[] = [
    {
      id: "vendor",
      title: "Vendor",
      width: 220,
      sortKey: "name",
      colClassName: "w-auto md:w-(--col-w)",
      cell: (row) => (
        <>
          <button
            type="button"
            onClick={() => setDrawer({ mode: "detail", row })}
            className="block max-w-full cursor-pointer truncate text-left font-semibold hover:underline"
            title={row.name}
          >
            {row.name}
          </button>
          <div className="truncate text-muted-foreground md:hidden">
            {row.perusahaan} · {row.tahun}
          </div>
        </>
      ),
    },
    {
      id: "perusahaan",
      title: "Perusahaan",
      width: 200,
      sortKey: "perusahaan",
      hideOnMobile: true,
      cellClassName: "truncate",
      cell: (row) => <span title={row.perusahaan}>{row.perusahaan}</span>,
    },
    {
      id: "tahun",
      title: "Tahun",
      width: 90,
      sortKey: "tahun",
      hideOnMobile: true,
      cellClassName: "tabular-nums",
      cell: (row) => row.tahun || "-",
    },
    {
      id: "sumber",
      title: "Sumber Vendor",
      width: 120,
      sortKey: "sumber",
      hideOnMobile: true,
      cellClassName: "truncate",
      cell: (row) => row.sumber || "-",
    },
    {
      id: "kategori",
      title: "Kategori",
      width: 120,
      hideOnMobile: true,
      cellClassName: "truncate",
      cell: (row) => row.kategori || "-",
    },
    {
      id: "pic",
      title: "PIC",
      width: 140,
      sortKey: "pic_name",
      hideOnMobile: true,
      cellClassName: "truncate",
      cell: (row) => row.pic_name || "-",
    },
    {
      id: "telepon",
      title: "No Telepon",
      width: 130,
      hideOnMobile: true,
      cellClassName: "truncate tabular-nums",
      cell: (row) => row.no_telepon || "-",
    },
    {
      id: "alamat",
      title: "Alamat",
      width: 220,
      hideOnMobile: true,
      cellClassName: "truncate",
      cell: (row) => <span title={row.alamat ?? ""}>{row.alamat || "-"}</span>,
    },
    {
      id: "top",
      title: "TOP",
      width: 100,
      cell: (row) =>
        row.is_top ? (
          <StatusBadge tone={TOP_TONE}>TOP {row.tahun_top || ""}</StatusBadge>
        ) : (
          <span className="text-muted-foreground">-</span>
        ),
    },
  ];

  const addButton = (
    <Button type="button" onClick={() => setDrawer({ mode: "create", row: null })}>
      <Plus className="size-4" aria-hidden />
      Tambah Supplier
    </Button>
  );

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6">
        <PageHeader
          title="Supplier"
          description="Data vendor per perusahaan, termasuk penanda TOP dan sumber data."
          actions={
            <>
              <Button type="button" variant="outline" onClick={() => downloadSupplierTemplate()}>
                <Download className="size-4" aria-hidden />
                Template
              </Button>
              <Button type="button" variant="outline" disabled={importing} onClick={() => fileRef.current?.click()}>
                {importing ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Upload className="size-4" aria-hidden />
                )}
                {importing ? "Mengimpor..." : "Import"}
              </Button>
              {addButton}
              <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImportFile} />
            </>
          }
        />

        <ContentCard>
          <DataGridToolbar
            search={draft.q}
            onSearchChange={(q) => setFilter("q", q)}
            searchPlaceholder="Cari vendor, PIC, telepon, alamat..."
            searchLabel="Cari supplier"
            onApply={filters.apply}
            onReset={filters.reset}
            activeCount={filters.activeCount}
            dirty={filters.dirty}
          >
            <SelectFilterField
              label="Perusahaan"
              allLabel="Semua perusahaan"
              options={filterOptions}
              value={draft.perusahaan}
              onChange={(v) => setFilter("perusahaan", v)}
            />
          </DataGridToolbar>

          {error ? (
            <div className="p-4">
              <ErrorNotice message={error} onRetry={() => setReloadKey((key) => key + 1)} />
            </div>
          ) : null}

          <DataGrid
            columns={columns}
            rows={rows}
            rowKey={(row) => row._id}
            sort={sort}
            onSortChange={(next) => {
              setSort(next);
              setPage(1);
            }}
            loading={loading}
            empty={
              error ? null : (
                <EmptyState
                  title={filtered ? "Supplier tidak ditemukan" : "Belum ada supplier"}
                  description={
                    filtered
                      ? "Coba ubah kata kunci atau filter."
                      : "Tambahkan satu per satu, atau impor dari Excel."
                  }
                  action={filtered ? null : addButton}
                />
              )
            }
            rowAction={{
              width: 52,
              cell: (row) => (
                <RowActions
                  label={row.name}
                  onView={() => setDrawer({ mode: "detail", row })}
                  onEdit={() => setDrawer({ mode: "edit", row })}
                  onDelete={() => setDeleteTarget(row)}
                />
              ),
            }}
          />

          <DataPagination
            page={pagination.page}
            pageSize={pagination.pageSize}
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

      {drawer?.mode === "detail" && drawer.row ? (
        <SupplierDetailDrawer
          row={drawer.row}
          onClose={() => setDrawer(null)}
          onEdit={() => setDrawer({ mode: "edit", row: drawer.row })}
        />
      ) : drawer ? (
        <SupplierFormDrawer
          key={drawer.row?._id ?? "new"}
          row={drawer.mode === "edit" ? drawer.row : null}
          perusahaanOptions={perusahaanOptions}
          onClose={() => setDrawer(null)}
          onSaved={(message) => {
            setDrawer(null);
            setToast(message);
            setReloadKey((key) => key + 1);
          }}
        />
      ) : null}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Hapus supplier?"
        message={
          deleteTarget ? (
            <>
              Supplier <strong>{deleteTarget.name}</strong> untuk{" "}
              <strong>{deleteTarget.perusahaan}</strong> tahun{" "}
              <strong>{deleteTarget.tahun}</strong> akan dihapus.
            </>
          ) : (
            ""
          )
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      {importSummary ? (
        <ImportResultCard
          summary={importSummary}
          onClose={() => setImportSummary(null)}
        />
      ) : null}

      {toast ? <Toast message={toast} onDone={() => setToast(null)} /> : null}
    </div>
  );
}

function ImportResultCard({
  summary,
  onClose,
}: {
  summary: ImportSummary;
  onClose: () => void;
}) {
  const changed = summary.inserted + summary.updated;
  const hasErrors = summary.errors.length > 0 || summary.failed > 0;
  const tone = hasErrors && changed === 0 ? "error" : hasErrors ? "warning" : "success";
  const title =
    tone === "error"
      ? "Impor gagal"
      : tone === "warning"
        ? "Impor selesai dengan catatan"
        : "Impor selesai";

  return (
    <div
      role={tone === "success" ? "status" : "alert"}
      className="fixed right-4 bottom-4 z-50 w-[min(92vw,26rem)] animate-in fade-in-0 slide-in-from-bottom-2 duration-200 sm:right-6 sm:bottom-6"
    >
      <div className="rounded-2xl bg-white p-4 shadow-xl ring-1 ring-black/5">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "grid h-10 w-10 shrink-0 place-items-center rounded-full",
              tone === "success" && "bg-emerald-50 text-emerald-600",
              tone === "warning" && "bg-amber-50 text-amber-600",
              tone === "error" && "bg-red-50 text-red-600",
            )}
          >
            {tone === "success" ? (
              <CheckCircle2 className="h-5 w-5" aria-hidden />
            ) : (
              <AlertTriangle className="h-5 w-5" aria-hidden />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900">{title}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {summary.inserted > 0 ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 tabular-nums">
                  {summary.inserted} ditambah
                </span>
              ) : null}
              {summary.updated > 0 ? (
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 tabular-nums">
                  {summary.updated} diperbarui
                </span>
              ) : null}
              {summary.failed > 0 ? (
                <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 tabular-nums">
                  {summary.failed} gagal
                </span>
              ) : null}
              {changed === 0 && !hasErrors ? (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                  0 perubahan
                </span>
              ) : null}
            </div>

            {summary.errors.length > 0 ? (
              <ul className="mt-2.5 max-h-32 space-y-1 overflow-y-auto rounded-xl bg-red-50/70 px-3 py-2 text-xs leading-relaxed text-red-700">
                {summary.errors.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            ) : null}
          </div>

          <button
            type="button"
            aria-label="Tutup ringkasan impor"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

function SupplierDetailDrawer({
  row,
  onClose,
  onEdit,
}: {
  row: SupplierRow;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <Drawer
      title="Detail Supplier"
      description={row.name}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Tutup
          </Button>
          <Button type="button" onClick={onEdit}>
            <Pencil className="size-4" aria-hidden />
            Ubah
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <DrawerSection title="Informasi vendor">
          <dl>
            <DrawerRow label="Vendor">{row.name}</DrawerRow>
            <DrawerRow label="Perusahaan">{row.perusahaan}</DrawerRow>
            <DrawerRow label="Tahun">{row.tahun}</DrawerRow>
            <DrawerRow label="Sumber Vendor">{row.sumber}</DrawerRow>
            <DrawerRow label="Link Sumber">{row.link_sumber}</DrawerRow>
            <DrawerRow label="Kategori">{row.kategori}</DrawerRow>
            <DrawerRow label="Status TOP">
              {row.is_top ? (
                <StatusBadge tone={TOP_TONE}>TOP {row.tahun_top || ""}</StatusBadge>
              ) : (
                "Belum TOP"
              )}
            </DrawerRow>
          </dl>
        </DrawerSection>

        <DrawerSection title="Kontak">
          <dl>
            <DrawerRow label="PIC">{row.pic_name}</DrawerRow>
            <DrawerRow label="No Telepon">{row.no_telepon}</DrawerRow>
            <DrawerRow label="Alamat">{row.alamat}</DrawerRow>
          </dl>
        </DrawerSection>

        <DrawerSection title="Riwayat">
          <dl>
            <DrawerRow label="Dibuat">
              {row.created_by?.name || "-"}
              <span className="block text-xs font-normal text-slate-500">{fmtDateTime(row.created_at)}</span>
            </DrawerRow>
            <DrawerRow label="Terakhir diubah">
              {row.updated_by?.name || "-"}
              <span className="block text-xs font-normal text-slate-500">{fmtDateTime(row.updated_at)}</span>
            </DrawerRow>
          </dl>
        </DrawerSection>
      </div>
    </Drawer>
  );
}

type RequiredField = "perusahaan" | "name" | "tahun";

function SupplierFormDrawer({
  row,
  perusahaanOptions,
  onClose,
  onSaved,
}: {
  /** null = tambah baru. */
  row: SupplierRow | null;
  perusahaanOptions: string[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState<FormState>(() => toFormState(row));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<RequiredField, string>>>({});

  const companyOptions = useMemo(() => {
    const values = new Set(perusahaanOptions);
    if (form.perusahaan) values.add(form.perusahaan);
    return Array.from(values).sort();
  }, [perusahaanOptions, form.perusahaan]);

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  }

  /** Atribut input yang sama untuk semua kolom teks. */
  function bind(key: Exclude<keyof FormState, "is_top">) {
    const invalid = !!fieldErrors[key as RequiredField];
    return {
      id: `supplier-${key}`,
      value: form[key],
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setField(key, event.target.value),
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? `supplier-${key}-error` : undefined,
    };
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const payload = toPayload(form);
    const missing: Partial<Record<RequiredField, string>> = {
      perusahaan: payload.perusahaan ? undefined : "Perusahaan wajib diisi",
      name: payload.name ? undefined : "Vendor wajib diisi",
      tahun: payload.tahun ? undefined : "Tahun wajib diisi",
    };
    setFieldErrors(missing);
    if (Object.values(missing).some(Boolean)) return;

    setSaving(true);
    setError("");
    try {
      const res = await fetch(row ? `/api/supplier/${row._id}` : "/api/supplier", {
        method: row ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json: unknown = await res.json().catch(() => null);
      if (!res.ok) throw new Error(apiError(json, "Gagal menyimpan supplier"));
      onSaved(row ? "Supplier diperbarui" : "Supplier ditambahkan");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan supplier");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      title={row ? "Ubah Supplier" : "Tambah Supplier"}
      description={row ? row.name : "Kolom bertanda * wajib diisi."}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="supplier-form" disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {saving ? "Menyimpan..." : "Simpan"}
          </Button>
        </>
      }
    >
      <form id="supplier-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {error ? <ErrorNotice message={error} /> : null}

        <DrawerSection title="Informasi vendor">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <DrawerFormRow label="Perusahaan" htmlFor="supplier-perusahaan" required error={fieldErrors.perusahaan}>
                <Select value={form.perusahaan} onValueChange={(v) => setField("perusahaan", v)}>
                  <SelectTrigger
                    id="supplier-perusahaan"
                    aria-invalid={!!fieldErrors.perusahaan || undefined}
                    className="w-full"
                  >
                    <SelectValue placeholder="Pilih perusahaan" />
                  </SelectTrigger>
                  <SelectContent className="z-[70]">
                    {companyOptions.map((value) => (
                      <SelectItem key={value} value={value}>
                        {value}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </DrawerFormRow>
            </div>
            <div className="sm:col-span-2">
              <DrawerFormRow label="Vendor" htmlFor="supplier-name" required error={fieldErrors.name}>
                <Input {...bind("name")} placeholder="Nama vendor / supplier" />
              </DrawerFormRow>
            </div>
            <DrawerFormRow label="Tahun" htmlFor="supplier-tahun" required error={fieldErrors.tahun}>
              <Input {...bind("tahun")} placeholder="2025" inputMode="numeric" />
            </DrawerFormRow>
            <DrawerFormRow label="Sumber Vendor" htmlFor="supplier-sumber">
              <Select value={form.sumber || "none"} onValueChange={(v) => setField("sumber", v === "none" ? "" : v)}>
                <SelectTrigger id="supplier-sumber" className="w-full">
                  <SelectValue placeholder="Pilih sumber" />
                </SelectTrigger>
                <SelectContent className="z-[70]">
                  <SelectItem value="none">Belum dipilih</SelectItem>
                  {(form.sumber && !(SUPPLIER_SUMBER as readonly string[]).includes(form.sumber) ? [form.sumber] : []).map((value) => (
                    <SelectItem key={value} value={value}>{value}</SelectItem>
                  ))}
                  {SUPPLIER_SUMBER.map((value) => (
                    <SelectItem key={value} value={value}>{value}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </DrawerFormRow>
            <DrawerFormRow label="Link Sumber" htmlFor="supplier-link_sumber">
              <Input {...bind("link_sumber")} placeholder="https://..." type="url" />
            </DrawerFormRow>
            <DrawerFormRow label="Kategori" htmlFor="supplier-kategori">
              <Select value={form.kategori || "none"} onValueChange={(v) => setField("kategori", v === "none" ? "" : v)}>
                <SelectTrigger id="supplier-kategori" className="w-full">
                  <SelectValue placeholder="Pilih kategori" />
                </SelectTrigger>
                <SelectContent className="z-[70]">
                  <SelectItem value="none">Belum dipilih</SelectItem>
                  {SUPPLIER_KATEGORI.map((value) => (
                    <SelectItem key={value} value={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </DrawerFormRow>
          </div>
        </DrawerSection>

        <DrawerSection title="Kontak">
          <div className="grid gap-4 sm:grid-cols-2">
            <DrawerFormRow label="PIC" htmlFor="supplier-pic_name">
              <Input {...bind("pic_name")} placeholder="Nama PIC" />
            </DrawerFormRow>
            <DrawerFormRow label="No Telepon" htmlFor="supplier-no_telepon">
              <Input {...bind("no_telepon")} placeholder="08xx" type="tel" />
            </DrawerFormRow>
            <div className="sm:col-span-2">
              <DrawerFormRow label="Alamat" htmlFor="supplier-alamat">
                <Textarea {...bind("alamat")} placeholder="Alamat vendor" rows={3} />
              </DrawerFormRow>
            </div>
          </div>
        </DrawerSection>

        <DrawerSection title="Status TOP">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="supplier-is_top" className="text-sm font-medium text-slate-900">
                Sudah TOP
              </label>
              <Switch.Root
                id="supplier-is_top"
                checked={form.is_top}
                onCheckedChange={(checked) => setField("is_top", checked)}
                className="inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-slate-300 p-0.5 transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none data-[state=checked]:bg-primary"
              >
                <Switch.Thumb className="block size-4 rounded-full bg-white shadow-xs transition-transform data-[state=checked]:translate-x-4" />
              </Switch.Root>
            </div>
            {form.is_top ? (
              <DrawerFormRow label="Tahun TOP" htmlFor="supplier-tahun_top">
                <Input {...bind("tahun_top")} placeholder="2024" inputMode="numeric" />
              </DrawerFormRow>
            ) : null}
          </div>
        </DrawerSection>
      </form>
    </Drawer>
  );
}
