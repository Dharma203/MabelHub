"use client";

import { hasSuperView } from "@/lib/roles";
import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Pencil, Plus, ShieldAlert } from "lucide-react";

import { DataGrid, type DataGridColumn, type DataGridSort } from "@/components/data-grid/data-grid";
import { DataGridToolbar } from "@/components/data-grid/data-grid-toolbar";
import { SelectFilterField } from "@/components/data-grid/filter-fields";
import { RowActions } from "@/components/data-grid/row-actions";
import { ContentCard } from "@/components/metronic/content-card";
import { Drawer, DrawerField } from "@/components/metronic/drawer";
import { PageHeader } from "@/components/metronic/page-header";
import ConfirmModal from "@/components/modals/ConfirmModal";
import { useSession } from "@/components/session/SessionProvider";
import { Toast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { DataPagination } from "@/components/ui/data-pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { useFilterState } from "@/hooks/use-filter-state";
import type { AdminMappingRow, AdminMappingSortKey, AdminOption } from "@/lib/admin-specialist-mapping";
import { appendFilterParams } from "@/lib/filter-state";
import { fmtDateTime } from "@/lib/format-date";
import { categoryLabel, SPECIALIST_CATEGORIES, type SpecialistCategory } from "@/lib/roles";

type Pagination = { page: number; pageSize: number; total: number; totalPages: number };

type ListResponse = {
  data: AdminMappingRow[];
  pagination: Pagination;
  unmappedAdmins: AdminOption[];
};

type ListResult = ListResponse & { key: string; error: string | null };

type DrawerState = { mode: "create" } | { mode: "edit" | "detail"; row: AdminMappingRow };

const PAGE_SIZE = 25;
const EMPTY_PAGINATION: Pagination = { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1 };
const EMPTY_FILTERS = { q: "", spesialisasi: "" };
const DEFAULT_SORT: DataGridSort<AdminMappingSortKey> = { key: "fullName", dir: "asc" };
const CATEGORY_OPTIONS = SPECIALIST_CATEGORIES.map((value) => ({ value, label: categoryLabel(value) }));

const ACTIVE_TONE = "border-emerald-200 bg-emerald-50 text-emerald-700";
const INACTIVE_TONE = "border-slate-200 bg-slate-100 text-slate-600";
const PRIMARY_TONE = "border-primary/30 bg-primary/5 text-primary";
const OTHER_TONE = "bg-slate-100 text-slate-700";

function CategoryBadges({ categories }: { categories: SpecialistCategory[] }) {
  if (categories.length === 0) return <span className="text-muted-foreground">-</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {categories.map((c) => (
        <StatusBadge key={c} tone={OTHER_TONE}>
          {categoryLabel(c)}
        </StatusBadge>
      ))}
    </div>
  );
}

export default function AdminSpecialistMappingPage() {
  const { user, loading: sessionLoading } = useSession();
  const allowed = hasSuperView(user?.role);

  const [sort, setSort] = useState(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<ListResult | null>(null);
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminMappingRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const filters = useFilterState(EMPTY_FILTERS, () => setPage(1));
  const { draft, applied, setFilter } = filters;

  const requestKey = [page, pageSize, sort.key, sort.dir, JSON.stringify(applied), reloadKey].join("|");
  const loading = result?.key !== requestKey;
  const rows = result?.data ?? [];
  const totals = result?.pagination ?? EMPTY_PAGINATION;
  const unmappedAdmins = result?.unmappedAdmins ?? [];
  const error = deleteError || (loading ? "" : (result?.error ?? ""));
  const filtered = filters.activeCount > 0 || applied.q !== "";

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sort: sort.key,
      dir: sort.dir,
    });
    appendFilterParams(params, applied);

    fetch(`/api/admin-specialist-mappings?${params}`, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Gagal mengambil data mapping");
        return json as ListResponse;
      })
      .then((json) => setResult({ ...json, key: requestKey, error: null }))
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setResult((prev) => ({
          key: requestKey,
          data: [],
          pagination: prev?.pagination ?? EMPTY_PAGINATION,
          unmappedAdmins: prev?.unmappedAdmins ?? [],
          error: e instanceof Error ? e.message : "Gagal mengambil data mapping",
        }));
      });

    return () => controller.abort();
  }, [allowed, requestKey, page, pageSize, sort, applied]);

  const reload = () => {
    setDeleteError("");
    setReloadKey((k) => k + 1);
  };

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin-specialist-mappings/${encodeURIComponent(deleteTarget.userId)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menghapus mapping");
      setToast("Mapping dihapus");
      reload();
    } catch (e: unknown) {
      setDeleteError(e instanceof Error ? e.message : "Gagal menghapus mapping");
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }

  const columns: DataGridColumn<AdminMappingRow, AdminMappingSortKey>[] = [
    {
      id: "admin",
      title: "Admin",
      width: 200,
      sortKey: "fullName",
      colClassName: "w-auto md:w-(--col-w)",
      cell: (row) => (
        <>
          <button
            type="button"
            onClick={() => setDrawer({ mode: "detail", row })}
            className="block max-w-full cursor-pointer truncate text-left font-semibold hover:underline"
          >
            {row.fullName}
          </button>
          <div className="truncate text-muted-foreground">{row.username || "-"}</div>
          <div className="mt-1 md:hidden">
            <StatusBadge tone={PRIMARY_TONE}>{categoryLabel(row.spesialisasiUtama)}</StatusBadge>
          </div>
        </>
      ),
    },
    {
      id: "utama",
      title: "Spesialisasi utama",
      width: 200,
      sortKey: "spesialisasiUtama",
      hideOnMobile: true,
      cell: (row) => <StatusBadge tone={PRIMARY_TONE}>{categoryLabel(row.spesialisasiUtama)}</StatusBadge>,
    },
    {
      id: "other",
      title: "Other spesialisasi",
      width: 320,
      hideOnMobile: true,
      cell: (row) => <CategoryBadges categories={row.otherSpesialisasi} />,
    },
    {
      id: "status",
      title: "Status user",
      width: 110,
      hideOnMobile: true,
      cell: (row) => (
        <StatusBadge tone={row.isActive ? ACTIVE_TONE : INACTIVE_TONE}>
          {row.isActive ? "Aktif" : "Nonaktif"}
        </StatusBadge>
      ),
    },
    {
      id: "updated",
      title: "Terakhir diubah",
      width: 160,
      sortKey: "updated_at",
      hideOnMobile: true,
      cellClassName: "tabular-nums",
      cell: (row) => fmtDateTime(row.updated_at),
    },
  ];

  if (sessionLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Memuat sesi" />
      </div>
    );
  }

  if (!allowed) {
    return (
      <EmptyState icon={ShieldAlert} title="Tidak punya akses" description="Halaman ini hanya untuk Superadmin." />
    );
  }

  const addButton = (
    <Button type="button" onClick={() => setDrawer({ mode: "create" })}>
      <Plus className="size-4" aria-hidden />
      Tambah Mapping
    </Button>
  );

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6">
        <PageHeader
          title="Mapping Admin Spesialisasi"
          description="Spesialisasi utama dan tambahan setiap Admin Specialist."
          actions={addButton}
        />

        <ContentCard>
          <DataGridToolbar
            search={draft.q}
            onSearchChange={(q) => setFilter("q", q)}
            searchPlaceholder="Cari nama, username, atau spesialisasi..."
            searchLabel="Cari mapping"
            onApply={filters.apply}
            onReset={filters.reset}
            activeCount={filters.activeCount}
            dirty={filters.dirty}
          >
            <SelectFilterField
              label="Spesialisasi"
              allLabel="Semua spesialisasi"
              options={CATEGORY_OPTIONS}
              value={draft.spesialisasi}
              onChange={(v) => setFilter("spesialisasi", v)}
            />
          </DataGridToolbar>

          {error ? (
            <div className="p-4">
              <ErrorNotice message={error} onRetry={reload} />
            </div>
          ) : null}

          <DataGrid
            columns={columns}
            rows={rows}
            rowKey={(row) => row.userId}
            sort={sort}
            onSortChange={(next) => {
              setSort(next);
              setPage(1);
            }}
            loading={loading}
            empty={
              error ? null : (
                <EmptyState
                  title={filtered ? "Mapping tidak ditemukan" : "Belum ada mapping"}
                  description={filtered ? "Coba ubah kata kunci atau filter." : "Tambahkan mapping untuk Admin Specialist."}
                  action={filtered ? null : addButton}
                />
              )
            }
            rowAction={{
              width: 52,
              cell: (row) => (
                <RowActions
                  label={row.fullName}
                  onView={() => setDrawer({ mode: "detail", row })}
                  onEdit={() => setDrawer({ mode: "edit", row })}
                  onDelete={() => setDeleteTarget(row)}
                />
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

      {drawer?.mode === "detail" ? (
        <DetailDrawer
          row={drawer.row}
          onClose={() => setDrawer(null)}
          onEdit={() => setDrawer({ mode: "edit", row: drawer.row })}
        />
      ) : drawer ? (
        <FormDrawer
          row={drawer.mode === "edit" ? drawer.row : null}
          unmappedAdmins={unmappedAdmins}
          onClose={() => setDrawer(null)}
          onSaved={(message) => {
            setDrawer(null);
            setToast(message);
            reload();
          }}
        />
      ) : null}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Hapus mapping?"
        message={
          <>
            Mapping spesialisasi <strong>{deleteTarget?.fullName}</strong> akan dihapus. Akun user tidak ikut terhapus.
          </>
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      {toast ? <Toast message={toast} onDone={() => setToast(null)} /> : null}
    </div>
  );
}

function DetailDrawer({
  row,
  onClose,
  onEdit,
}: {
  row: AdminMappingRow;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <Drawer
      title="Detail Mapping"
      description={row.fullName}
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
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <DrawerField label="Nama admin">{row.fullName}</DrawerField>
        <DrawerField label="Username">{row.username}</DrawerField>
        <DrawerField label="Status user">{row.isActive ? "Aktif" : "Nonaktif"}</DrawerField>
        <DrawerField label="Spesialisasi utama">{categoryLabel(row.spesialisasiUtama)}</DrawerField>
        <div className="sm:col-span-2">
          <DrawerField label="Other spesialisasi">
            <CategoryBadges categories={row.otherSpesialisasi} />
          </DrawerField>
        </div>
        <DrawerField label="Dibuat">{`${row.created_by_name || "-"} · ${fmtDateTime(row.created_at)}`}</DrawerField>
        <DrawerField label="Terakhir diubah">
          {`${row.updated_by_name || "-"} · ${fmtDateTime(row.updated_at)}`}
        </DrawerField>
      </dl>
    </Drawer>
  );
}

function FormDrawer({
  row,
  unmappedAdmins,
  onClose,
  onSaved,
}: {
  /** null = tambah baru. */
  row: AdminMappingRow | null;
  unmappedAdmins: AdminOption[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [userId, setUserId] = useState(row?.userId ?? "");
  const [utama, setUtama] = useState<SpecialistCategory | "">(row?.spesialisasiUtama ?? "");
  const [others, setOthers] = useState<SpecialistCategory[]>(row?.otherSpesialisasi ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const noAdminLeft = !row && unmappedAdmins.length === 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!userId) return setError("Admin wajib dipilih");
    if (!utama) return setError("Spesialisasi utama wajib dipilih");

    setSaving(true);
    setError("");
    try {
      const res = await fetch(
        row ? `/api/admin-specialist-mappings/${encodeURIComponent(row.userId)}` : "/api/admin-specialist-mappings",
        {
          method: row ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, spesialisasiUtama: utama, otherSpesialisasi: others }),
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan mapping");
      onSaved(row ? "Mapping diperbarui" : "Mapping ditambahkan");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan mapping");
      setSaving(false);
    }
  }

  return (
    <Drawer
      title={row ? "Ubah Mapping" : "Tambah Mapping"}
      description={row ? row.fullName : "Pilih admin lalu tentukan spesialisasinya."}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="mapping-form" disabled={saving || noAdminLeft}>
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {saving ? "Menyimpan..." : "Simpan"}
          </Button>
        </>
      }
    >
      <form id="mapping-form" onSubmit={submit} className="flex flex-col gap-4">
        {row ? null : (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="mapping-admin" className="text-sm font-medium text-slate-900">
              Admin <span className="text-red-600">*</span>
            </label>
            <Select value={userId} onValueChange={setUserId} disabled={noAdminLeft}>
              <SelectTrigger id="mapping-admin" className="w-full">
                <SelectValue placeholder={noAdminLeft ? "Semua admin sudah punya mapping" : "Pilih admin"} />
              </SelectTrigger>
              <SelectContent className="z-[70]">
                {unmappedAdmins.map((a) => (
                  <SelectItem key={a.userId} value={a.userId}>
                    {a.fullName} ({a.username})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="mapping-primary" className="text-sm font-medium text-slate-900">
            Spesialisasi utama <span className="text-red-600">*</span>
          </label>
          <Select
            value={utama}
            onValueChange={(v) => {
              setUtama(v as SpecialistCategory);
              setOthers((list) => list.filter((c) => c !== v));
            }}
          >
            <SelectTrigger id="mapping-primary" className="w-full">
              <SelectValue placeholder="Pilih spesialisasi utama" />
            </SelectTrigger>
            <SelectContent className="z-[70]">
              {CATEGORY_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium text-slate-900">Other spesialisasi</legend>
          <p className="text-xs text-slate-500">Opsional, boleh lebih dari satu.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {CATEGORY_OPTIONS.map((o) => {
              const isPrimary = o.value === utama;
              return (
                <label
                  key={o.value}
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-800 hover:bg-slate-50 has-disabled:cursor-not-allowed has-disabled:bg-slate-50 has-disabled:text-slate-500"
                >
                  <input
                    type="checkbox"
                    checked={others.includes(o.value)}
                    disabled={isPrimary}
                    onChange={(e) =>
                      setOthers((list) =>
                        e.target.checked ? [...list, o.value] : list.filter((c) => c !== o.value),
                      )
                    }
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span className="min-w-0">
                    {o.label}
                    {isPrimary ? <span className="block text-xs">Sudah jadi utama</span> : null}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {error ? (
          <p role="alert" className="text-sm font-medium text-red-600">
            {error}
          </p>
        ) : null}
      </form>
    </Drawer>
  );
}
