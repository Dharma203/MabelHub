"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Plus } from "lucide-react";

import { DataGrid, type DataGridColumn } from "@/components/data-grid/data-grid";
import { DataGridToolbar } from "@/components/data-grid/data-grid-toolbar";
import { SelectFilterField } from "@/components/data-grid/filter-fields";
import { ContentCard } from "@/components/metronic/content-card";
import { Drawer, DrawerFormRow } from "@/components/metronic/drawer";
import { PageHeader } from "@/components/metronic/page-header";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/button";
import { DataPagination } from "@/components/ui/data-pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFilterState } from "@/hooks/use-filter-state";
import { fmtDateTime } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import {
  NEGOTIATION_LABELS,
  NEGOTIATION_STATUSES,
  NEGOTIATION_TONES,
  type Costing,
  type NegotiationStatus,
  type PriceHistory,
  type PriceRequest,
} from "@/lib/procurement";

import { api, canOpen, percent, send, type Json } from "./shared";

type Row = {
  _id: string;
  code: string;
  judul: string;
  instansi: string;
  sphNumber: string | null;
  status: NegotiationStatus;
  itemCount: number;
  updatedAt: string;
  costing: Costing;
};

type Dashboard = {
  data: Row[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  summary: {
    total: number;
    negosiasi: number;
    deal: number;
    pendingRequests: number;
    totalJual: number;
    margin: number;
  };
  requests: (Json<PriceRequest> & {
    procurementId: string;
    code: string;
    itemName: string;
    hargaSekarang: number | null;
  })[];
  history: (Json<PriceHistory> & { procurementId: string; code: string })[];
  sph: { number: string; issuedAt: string; instansi: string; procurementId: string | null }[];
};

type Supplier = { _id: string; perusahaan: string; name: string; pic_name: string | null; no_telepon: string | null };

const TABS = [
  { id: "pengadaan", label: "Pengadaan" },
  { id: "request", label: "Request Harga" },
  { id: "sph", label: "SPH Dirilis" },
  { id: "riwayat", label: "Riwayat Harga" },
  { id: "supplier", label: "Supplier & Vendor" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const EMPTY_FILTERS = { q: "", status: "" };
const STATUS_OPTIONS = NEGOTIATION_STATUSES.map((s) => ({ value: s, label: NEGOTIATION_LABELS[s] }));

const HISTORY_LABELS: Record<PriceHistory["kind"], string> = {
  HARGA_BELI: "Harga beli",
  HARGA_JUAL: "Harga jual",
  TAKE_DOWN: "Take down",
  TAYANG: "Tayang kembali",
  STATUS: "Status negosiasi",
  BIAYA_LAIN: "Biaya lain",
};

const historyValue = (value: number | string | null) => (typeof value === "string" ? value : formatRupiah(value));

function SimpleTable({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (rows.length === 0) return <EmptyState title={empty} />;
  return (
    <div className="overflow-x-auto">
      <Table className="text-xs">
        <TableHeader>
          <TableRow className="bg-slate-50/80">
            {head.map((title) => (
              <TableHead key={title} className="h-8 px-3">
                {title}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((cells, i) => (
            <TableRow key={i}>
              {cells.map((cell, j) => (
                <TableCell key={j} className="px-3 py-2 align-top">
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const codeLink = (id: string, code: string) => (
  <Link href={`/mpms/${id}`} className="font-semibold hover:underline">
    {code}
  </Link>
);

function SupplierPanel() {
  const [rows, setRows] = useState<Supplier[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<{ data: Supplier[] }>(`/api/supplier?pageSize=50&sort=name&dir=asc&q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      })
        .then((json) => {
          setRows(json.data);
          setError("");
        })
        .catch((e: Error) => {
          if (e.name !== "AbortError") setError(e.message);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  return (
    <>
      <div className="border-b border-border p-3">
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Cari supplier"
          placeholder="Cari vendor, PIC, telepon..."
          className="sm:max-w-md"
        />
      </div>
      {error ? <ErrorNotice message={error} className="m-4" /> : null}
      {rows ? (
        <SimpleTable
          head={["Vendor", "Perusahaan", "PIC", "Telepon"]}
          empty="Supplier tidak ditemukan"
          rows={rows.map((s) => [s.name, s.perusahaan, s.pic_name || "-", s.no_telepon || "-"])}
        />
      ) : error ? null : (
        <Loader2 className="mx-auto my-8 size-5 animate-spin text-slate-400" aria-label="Memuat" />
      )}
    </>
  );
}

export default function MpmsPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const allowed = !!user && canOpen(user.role);

  const [tab, setTab] = useState<Tab>("pengadaan");
  const [page, setPage] = useState(1);
  const filters = useFilterState(EMPTY_FILTERS, () => setPage(1));
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ judul: "", instansi: "" });
  const [formError, setFormError] = useState("");

  const { q, status } = filters.applied;

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), q, status });
    api<Dashboard>(`/api/mpms?${params}`, { signal: controller.signal })
      .then((json) => {
        setDashboard(json);
        setError("");
        setLoading(false);
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setError(e.message);
        setLoading(false);
      });
    return () => controller.abort();
  }, [allowed, page, q, status, reloadKey]);

  async function create(body: { judul?: string; instansi?: string; sphNumber?: string }) {
    setSaving(true);
    setFormError("");
    try {
      const json = await api<{ data: { _id: string } }>("/api/mpms", send("POST", body));
      router.push(`/mpms/${json.data._id}`);
    } catch (e) {
      const message = (e as Error).message;
      if (body.sphNumber) setError(message);
      else setFormError(message);
      setSaving(false);
    }
  }

  if (sessionLoading) {
    return <Loader2 className="mx-auto mt-24 size-6 animate-spin text-slate-400" aria-label="Memuat" />;
  }
  if (!allowed) {
    return <EmptyState icon={Lock} title="Tidak berwenang" description="Halaman ini khusus Admin Procurement." />;
  }

  const summary = dashboard?.summary;
  const stats = [
    { label: "Pengadaan", value: summary?.total },
    { label: "Sedang negosiasi", value: summary?.negosiasi },
    { label: "Deal", value: summary?.deal },
    { label: "Request harga menunggu", value: summary?.pendingRequests },
    { label: "Nilai penawaran", value: summary && formatRupiah(summary.totalJual) },
    { label: "Margin", value: summary && formatRupiah(summary.margin) },
  ];

  const columns: DataGridColumn<Row>[] = [
    { id: "code", title: "Kode", width: 140, cell: (row) => codeLink(row._id, row.code) },
    {
      id: "judul",
      title: "Pengadaan",
      width: 240,
      cellClassName: "truncate",
      cell: (row) => (
        <span title={row.judul}>
          {row.judul}
          <span className="block truncate text-muted-foreground">{row.sphNumber || row.instansi || "-"}</span>
        </span>
      ),
    },
    { id: "items", title: "Item", width: 70, hideOnMobile: true, align: "right", cell: (row) => row.itemCount },
    {
      id: "beli",
      title: "Harga beli",
      width: 140,
      hideOnMobile: true,
      align: "right",
      cell: (row) => formatRupiah(row.costing.totalBeli),
    },
    {
      id: "jual",
      title: "Harga jual",
      width: 140,
      hideOnMobile: true,
      align: "right",
      cell: (row) => formatRupiah(row.costing.totalJual),
    },
    {
      id: "margin",
      title: "Margin",
      width: 150,
      hideOnMobile: true,
      align: "right",
      cell: (row) => (
        <span className={row.costing.margin < 0 ? "text-red-600" : undefined}>
          {formatRupiah(row.costing.margin)}
          <span className="block text-muted-foreground">{percent(row.costing.marginPct)}</span>
        </span>
      ),
    },
    {
      id: "status",
      title: "Negosiasi",
      width: 120,
      cell: (row) => (
        <StatusBadge tone={NEGOTIATION_TONES[row.status]}>{NEGOTIATION_LABELS[row.status]}</StatusBadge>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6">
        <PageHeader
          title="Admin Procurement"
          description="Harga, supplier, negosiasi, margin, dan kebutuhan pengadaan."
          actions={
            <Button type="button" onClick={() => setCreating(true)}>
              <Plus className="size-4" aria-hidden />
              Tambah Pengadaan
            </Button>
          }
        />

        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {stats.map((s) => (
            <ContentCard key={s.label} className="p-4">
              <dt className="text-xs text-slate-500">{s.label}</dt>
              <dd className="mt-1 text-lg font-semibold break-words text-slate-900 tabular-nums">{s.value ?? "-"}</dd>
            </ContentCard>
          ))}
        </dl>

        {error ? <ErrorNotice message={error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}

        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Button
              key={t.id}
              type="button"
              variant={tab === t.id ? "primary" : "outline"}
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </Button>
          ))}
        </div>

        <ContentCard>
          {tab === "pengadaan" ? (
            <>
              <DataGridToolbar
                search={filters.draft.q}
                onSearchChange={(value) => filters.setFilter("q", value)}
                searchPlaceholder="Cari kode, judul, instansi, nomor SPH..."
                searchLabel="Cari pengadaan"
                onApply={filters.apply}
                onReset={filters.reset}
                activeCount={filters.activeCount}
                dirty={filters.dirty}
              >
                <SelectFilterField
                  label="Negosiasi"
                  allLabel="Semua status"
                  options={STATUS_OPTIONS}
                  value={filters.draft.status}
                  onChange={(value) => filters.setFilter("status", value)}
                />
              </DataGridToolbar>
              <DataGrid
                columns={columns}
                rows={dashboard?.data ?? []}
                rowKey={(row) => row._id}
                sort={{ key: "", dir: "desc" }}
                onSortChange={() => {}}
                loading={loading}
                empty={
                  error ? null : (
                    <EmptyState
                      title="Belum ada pengadaan"
                      description="Tambahkan manual, atau buat dari tab SPH Dirilis."
                    />
                  )
                }
                rowAction={{
                  width: 80,
                  cell: (row) => (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/mpms/${row._id}`}>Buka</Link>
                    </Button>
                  ),
                }}
              />
              {dashboard ? (
                <DataPagination
                  {...dashboard.pagination}
                  pageSizes={[dashboard.pagination.pageSize]}
                  busy={loading}
                  onPageChange={setPage}
                  onPageSizeChange={() => {}}
                />
              ) : null}
            </>
          ) : null}

          {tab === "request" ? (
            <SimpleTable
              head={["Pengadaan", "Barang", "Harga sekarang", "Diminta", "Alasan", "Diajukan"]}
              empty="Tidak ada request penyesuaian harga yang menunggu"
              rows={(dashboard?.requests ?? []).map((r) => [
                codeLink(r.procurementId, r.code),
                r.itemName,
                formatRupiah(r.hargaSekarang),
                formatRupiah(r.hargaDiminta),
                r.alasan,
                `${r.createdBy} · ${fmtDateTime(r.createdAt)}`,
              ])}
            />
          ) : null}

          {tab === "sph" ? (
            <SimpleTable
              head={["Nomor SPH", "Instansi", "Dirilis", "Pengadaan"]}
              empty="Belum ada SPH yang dirilis"
              rows={(dashboard?.sph ?? []).map((s) => [
                s.number,
                s.instansi,
                fmtDateTime(s.issuedAt),
                s.procurementId ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/mpms/${s.procurementId}`}>Buka</Link>
                  </Button>
                ) : (
                  <Button type="button" size="sm" disabled={saving} onClick={() => create({ sphNumber: s.number })}>
                    Buat pengadaan
                  </Button>
                ),
              ])}
            />
          ) : null}

          {tab === "riwayat" ? (
            <SimpleTable
              head={["Waktu", "Pengadaan", "Barang", "Perubahan", "Dari", "Menjadi", "Oleh"]}
              empty="Belum ada perubahan harga"
              rows={(dashboard?.history ?? []).map((h) => [
                fmtDateTime(h.at),
                codeLink(h.procurementId, h.code),
                h.itemName,
                <span key="kind">
                  {HISTORY_LABELS[h.kind]}
                  {h.note ? <span className="block text-muted-foreground">{h.note}</span> : null}
                </span>,
                historyValue(h.from),
                historyValue(h.to),
                h.by,
              ])}
            />
          ) : null}

          {tab === "supplier" ? <SupplierPanel /> : null}
        </ContentCard>
      </div>

      {creating ? (
        <Drawer
          title="Tambah Pengadaan"
          onClose={() => setCreating(false)}
          footer={
            <>
              <Button type="button" variant="outline" onClick={() => setCreating(false)}>
                Batal
              </Button>
              <Button type="button" disabled={saving || !form.judul.trim()} onClick={() => create(form)}>
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Simpan
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            {formError ? <ErrorNotice message={formError} /> : null}
            <DrawerFormRow label="Judul pengadaan" htmlFor="judul" required>
              <Input id="judul" value={form.judul} onChange={(e) => setForm({ ...form, judul: e.target.value })} />
            </DrawerFormRow>
            <DrawerFormRow label="Instansi" htmlFor="instansi">
              <Input
                id="instansi"
                value={form.instansi}
                onChange={(e) => setForm({ ...form, instansi: e.target.value })}
              />
            </DrawerFormRow>
          </div>
        </Drawer>
      ) : null}
    </div>
  );
}
