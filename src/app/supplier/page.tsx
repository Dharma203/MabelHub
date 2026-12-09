"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  EllipsisVertical,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import { Toast } from "@/components/Toast";
import ConfirmModal from "@/components/modals/ConfirmModal";
import { useSession } from "@/components/session/SessionProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataPagination } from "@/components/ui/data-pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import {
  ADMIN_BUTTON,
  FIELD_CONTROL,
  FormField,
} from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import SearchableSelect from "@/components/ui/SearchableSelect";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { fmtDateTime } from "@/lib/format-date";
import { isRecord } from "@/lib/json";
import { cn } from "@/lib/utils";
import {
  downloadSupplierTemplate,
  parseSupplierExcelFile,
} from "@/lib/supplier-excel";
import type { SupplierFields } from "@/lib/supplier";

type UserRef = { _id?: string; name?: string };

type SupplierRow = {
  _id: string;
  perusahaan: string;
  name: string;
  tahun: string;
  sumber: string | null;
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
  const authorized = user?.role === "SUPERADMIN";

  const [rows, setRows] = useState<SupplierRow[]>([]);
  const [pagination, setPagination] = useState<Pagination>(EMPTY_PAGINATION);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [perusahaan, setPerusahaan] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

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
    if (user.role !== "SUPERADMIN") router.replace("/dashboard");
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

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const requestKey = `${query}|${perusahaan}|${page}|${pageSize}|${reloadKey}`;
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
    });
    if (query) params.set("q", query);
    if (perusahaan) params.set("perusahaan", perusahaan);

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
  }, [authorized, query, perusahaan, page, pageSize, reloadKey]);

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

  const startIndex = (pagination.page - 1) * pagination.pageSize;

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
              Supplier
            </h1>
            <p className="mt-2 max-w-xl text-sm font-medium text-slate-500">
              Data vendor per perusahaan, termasuk penanda TOP dan sumber data.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => downloadSupplierTemplate()}
              className={cn(
                ADMIN_BUTTON,
                "border-gray-200 bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              <Download className="h-4 w-4" aria-hidden />
              Template
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={importing}
              onClick={() => fileRef.current?.click()}
              className={cn(
                ADMIN_BUTTON,
                "border-gray-200 bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Upload className="h-4 w-4" aria-hidden />
              )}
              {importing ? "Mengimpor..." : "Import"}
            </Button>
            <Button
              type="button"
              onClick={() => setDrawer({ mode: "create", row: null })}
              className={ADMIN_BUTTON}
            >
              <Plus className="h-4 w-4" aria-hidden />
              Tambah Supplier
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={handleImportFile}
            />
          </div>
        </header>

        {error ? (
          <ErrorNotice
            className="mt-5"
            message={error}
            onRetry={() => setReloadKey((key) => key + 1)}
          />
        ) : null}

        <section className="mt-5 rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4 sm:p-5">
            <div className="relative min-w-0 flex-1 sm:max-w-sm">
              <Search
                className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <Input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari vendor, PIC, telepon, alamat..."
                aria-label="Cari supplier"
                className={cn(FIELD_CONTROL, "pl-11")}
              />
            </div>
            <div className="w-full sm:w-64">
              <SearchableSelect
                options={filterOptions}
                value={perusahaan}
                onChange={(value) => {
                  setPerusahaan(value);
                  setPage(1);
                }}
                placeholder="Semua perusahaan"
                isClearable
              />
            </div>
            <Badge
              variant="outline"
              className="ml-auto h-7 rounded-full border-gray-200 bg-white px-3 text-xs font-bold text-slate-700 tabular-nums"
            >
              {pagination.total} supplier
            </Badge>
          </div>

          <Table>
            <TableHeader>
              <TableRow className="border-b border-slate-200 bg-slate-50/80 hover:bg-slate-50/80 [&>th]:px-5 [&>th]:py-3.5 [&>th:first-child]:pl-6 [&>th:last-child]:pr-6">
                <TableHead className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  No
                </TableHead>
                <TableHead className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  Perusahaan
                </TableHead>
                <TableHead className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  Vendor
                </TableHead>
                <TableHead className="hidden text-[11px] font-bold tracking-wider text-slate-500 uppercase sm:table-cell">
                  Tahun
                </TableHead>
                <TableHead className="hidden text-[11px] font-bold tracking-wider text-slate-500 uppercase lg:table-cell">
                  Sumber
                </TableHead>
                <TableHead className="hidden text-[11px] font-bold tracking-wider text-slate-500 uppercase md:table-cell">
                  PIC
                </TableHead>
                <TableHead className="hidden text-[11px] font-bold tracking-wider text-slate-500 uppercase xl:table-cell">
                  No Telepon
                </TableHead>
                <TableHead className="hidden text-[11px] font-bold tracking-wider text-slate-500 uppercase xl:table-cell">
                  Alamat
                </TableHead>
                <TableHead className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  TOP
                </TableHead>
                <TableHead className="text-right text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  Aksi
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-slate-100">
              {loading ? (
                <TableRow className="hover:bg-transparent [&>td]:px-5 [&>td]:py-3.5">
                  <TableCell colSpan={10} className="py-14 text-center">
                    <Loader2
                      className="mx-auto h-5 w-5 animate-spin text-slate-400"
                      aria-hidden
                    />
                    <p className="mt-2 text-sm font-medium text-slate-500">
                      Memuat data supplier...
                    </p>
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={10} className="p-0 whitespace-normal">
                    <EmptyState
                      icon={Plus}
                      title={query || perusahaan ? "Supplier tidak ditemukan" : "Belum ada supplier"}
                      description={
                        query || perusahaan
                          ? "Longgarkan pencarian atau filter perusahaan."
                          : "Tambahkan satu per satu lewat tombol Tambah Supplier, atau impor dari Excel."
                      }
                      action={
                        query || perusahaan ? (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setSearch("");
                              setPerusahaan("");
                              setPage(1);
                            }}
                            className="h-10 rounded-full border-gray-200 px-4 text-sm font-semibold"
                          >
                            Hapus filter
                          </Button>
                        ) : null
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row, index) => (
                  <TableRow
                    key={row._id}
                    className="hover:bg-slate-50/80 [&>td]:px-5 [&>td]:py-3.5 [&>td:first-child]:pl-6 [&>td:last-child]:pr-6"
                  >
                    <TableCell className="text-sm text-slate-500 tabular-nums">
                      {startIndex + index + 1}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm font-semibold text-slate-800" title={row.perusahaan}>
                        {row.perusahaan}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 sm:hidden">
                        {row.tahun}
                        {row.pic_name ? ` · ${row.pic_name}` : ""}
                      </div>
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => setDrawer({ mode: "detail", row })}
                        className="max-w-[280px] truncate text-left text-sm font-semibold text-slate-800 hover:text-primary hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        title={row.name}
                      >
                        {row.name}
                      </button>
                    </TableCell>
                    <TableCell className="hidden text-sm text-slate-600 tabular-nums sm:table-cell">
                      {row.tahun || "-"}
                    </TableCell>
                    <TableCell className="hidden text-sm text-slate-600 lg:table-cell">
                      {row.sumber || "-"}
                    </TableCell>
                    <TableCell className="hidden text-sm text-slate-600 md:table-cell">
                      {row.pic_name || "-"}
                    </TableCell>
                    <TableCell className="hidden text-sm text-slate-600 tabular-nums xl:table-cell">
                      {row.no_telepon || "-"}
                    </TableCell>
                    <TableCell className="hidden max-w-[240px] truncate text-sm text-slate-600 xl:table-cell">
                      <span title={row.alamat ?? ""}>{row.alamat || "-"}</span>
                    </TableCell>
                    <TableCell>
                      {row.is_top ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-200 bg-emerald-50 text-[11px] font-bold text-emerald-700"
                        >
                          TOP {row.tahun_top || ""}
                        </Badge>
                      ) : (
                        <span className="text-sm text-slate-400">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Aksi ${row.name}`}
                            className="h-9 w-9 rounded-full border border-gray-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                          >
                            <EllipsisVertical className="h-4 w-4" aria-hidden />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent
                          align="end"
                          sideOffset={6}
                          className="w-44 rounded-xl border border-slate-200 p-1.5 shadow-lg"
                        >
                          <PopoverClose asChild>
                            <button
                              type="button"
                              onClick={() => setDrawer({ mode: "detail", row })}
                              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none"
                            >
                              <Eye className="h-4 w-4 text-slate-500" aria-hidden />
                              Lihat
                            </button>
                          </PopoverClose>
                          <PopoverClose asChild>
                            <button
                              type="button"
                              onClick={() => setDrawer({ mode: "edit", row })}
                              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none"
                            >
                              <Pencil className="h-4 w-4 text-slate-500" aria-hidden />
                              Ubah
                            </button>
                          </PopoverClose>
                          <PopoverClose asChild>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(row)}
                              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 focus-visible:bg-red-50 focus-visible:outline-none"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden />
                              Hapus
                            </button>
                          </PopoverClose>
                        </PopoverContent>
                      </Popover>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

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
        </section>
      </div>

      {drawer ? (
        <SupplierDrawer
          key={`${drawer.mode}-${drawer.row?._id ?? "new"}`}
          mode={drawer.mode}
          row={drawer.row}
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

function Info({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <div className="text-xs font-semibold text-slate-900">{label}</div>
      <div className="mt-1 text-sm font-medium break-words text-slate-800">
        {value ? value : "-"}
      </div>
    </div>
  );
}

function SupplierDrawer({
  mode,
  row,
  perusahaanOptions,
  onClose,
  onSaved,
}: {
  mode: DrawerMode;
  row: SupplierRow | null;
  perusahaanOptions: string[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState<FormState>(() => toFormState(row));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isDetail = mode === "detail";
  const title =
    mode === "create" ? "Tambah Supplier" : mode === "edit" ? "Edit Supplier" : "Detail Supplier";

  const companyOptions = useMemo(() => {
    const values = new Set(perusahaanOptions);
    if (form.perusahaan) values.add(form.perusahaan);
    return Array.from(values)
      .sort()
      .map((value) => ({ value, label: value }));
  }, [perusahaanOptions, form.perusahaan]);

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const payload = toPayload(form);
    if (!payload.perusahaan) return setError("Perusahaan wajib diisi");
    if (!payload.name) return setError("Vendor wajib diisi");
    if (!payload.tahun) return setError("Tahun wajib diisi");

    setSaving(true);
    setError("");
    try {
      const res = await fetch(
        mode === "create" ? "/api/supplier" : `/api/supplier/${row?._id}`,
        {
          method: mode === "create" ? "POST" : "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(payload),
        },
      );
      const json: unknown = await res.json().catch(() => null);
      if (!res.ok) throw new Error(apiError(json, "Gagal menyimpan supplier"));
      onSaved(mode === "create" ? "Supplier ditambahkan" : "Supplier diperbarui");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan supplier");
    } finally {
      setSaving(false);
    }
  }

  if (isDetail) {
    return (
      <Drawer
        title={title}
        subtitle={row?.name}
        onClose={onClose}
        footer={
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className={cn(ADMIN_BUTTON, "border-gray-200 text-slate-700")}
          >
            Tutup
          </Button>
        }
      >
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <Info label="Perusahaan" value={row?.perusahaan} />
          <Info label="Vendor" value={row?.name} />
          <Info label="Tahun" value={row?.tahun} />
          <Info label="Sumber" value={row?.sumber} />
          <Info label="PIC" value={row?.pic_name} />
          <Info label="No Telepon" value={row?.no_telepon} />
          <Info label="Sudah TOP" value={row?.is_top ? "Ya" : "Tidak"} />
          <Info label="Tahun TOP" value={row?.tahun_top} />
          <div className="sm:col-span-2">
            <Info label="Alamat" value={row?.alamat} />
          </div>
        </div>

        <div className="mt-6 grid gap-x-6 gap-y-5 border-t border-slate-100 pt-5 sm:grid-cols-2">
          <Info
            label="Dibuat"
            value={`${row?.created_by?.name || "-"} · ${fmtDateTime(row?.created_at)}`}
          />
          <Info
            label="Terakhir diubah"
            value={`${row?.updated_by?.name || "-"} · ${fmtDateTime(row?.updated_at)}`}
          />
        </div>
      </Drawer>
    );
  }

  return (
    <Drawer title={title} subtitle="Isi data supplier" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <FormField label="Perusahaan" required>
          <SearchableSelect
            options={companyOptions}
            value={form.perusahaan}
            onChange={(value) => setField("perusahaan", value)}
            placeholder="Pilih perusahaan"
          />
        </FormField>

        <FormField label="Vendor" required>
          <Input
            value={form.name}
            onChange={(event) => setField("name", event.target.value)}
            placeholder="Nama vendor / supplier"
            className={FIELD_CONTROL}
          />
        </FormField>

        <div className="grid grid-cols-2 gap-4">
          <FormField label="Tahun" required>
            <Input
              value={form.tahun}
              onChange={(event) => setField("tahun", event.target.value)}
              placeholder="2025"
              inputMode="numeric"
              className={FIELD_CONTROL}
            />
          </FormField>
          <FormField label="Sumber">
            <Input
              value={form.sumber}
              onChange={(event) => setField("sumber", event.target.value)}
              placeholder="Website, referensi..."
              className={FIELD_CONTROL}
            />
          </FormField>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <FormField label="PIC">
            <Input
              value={form.pic_name}
              onChange={(event) => setField("pic_name", event.target.value)}
              placeholder="Nama PIC"
              className={FIELD_CONTROL}
            />
          </FormField>
          <FormField label="No Telepon">
            <Input
              value={form.no_telepon}
              onChange={(event) => setField("no_telepon", event.target.value)}
              placeholder="08xx"
              className={FIELD_CONTROL}
            />
          </FormField>
        </div>

        <FormField label="Alamat">
          <Textarea
            value={form.alamat}
            onChange={(event) => setField("alamat", event.target.value)}
            placeholder="Alamat vendor"
            rows={2}
            className={cn(FIELD_CONTROL, "h-auto min-h-24 py-3")}
          />
        </FormField>

        <div className="grid grid-cols-2 items-end gap-4">
          <label className="flex h-12 cursor-pointer items-center gap-2.5 rounded-xl border border-gray-200 bg-white px-4 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.is_top}
              onChange={(event) => setField("is_top", event.target.checked)}
              className="h-4 w-4 accent-sky-600"
            />
            Sudah TOP
          </label>
          <FormField label="Tahun TOP">
            <Input
              value={form.tahun_top}
              onChange={(event) => setField("tahun_top", event.target.value)}
              placeholder={form.is_top ? "2024" : "Isi jika sudah TOP"}
              inputMode="numeric"
              disabled={!form.is_top}
              className={FIELD_CONTROL}
            />
          </FormField>
        </div>

        {error ? (
          <p className="text-sm font-semibold text-red-600" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2.5 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={saving}
            className={cn(ADMIN_BUTTON, "border-gray-200 text-slate-700")}
          >
            Batal
          </Button>
          <Button type="submit" disabled={saving} className={ADMIN_BUTTON}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {saving ? "Menyimpan..." : "Simpan"}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}

function Drawer({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label="Tutup panel"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/45"
      />
      <div className="absolute inset-y-0 right-0 flex w-full max-w-xl animate-in flex-col bg-white shadow-2xl duration-200 slide-in-from-right-4">
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-5">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-1 text-sm font-medium text-slate-500">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer ? (
          <footer className="flex justify-end gap-2.5 border-t border-slate-100 px-6 py-4">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>
  );
}
