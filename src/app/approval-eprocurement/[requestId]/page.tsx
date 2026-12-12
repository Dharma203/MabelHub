"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ExternalLink, FileText, Loader2, ShieldAlert } from "lucide-react";
import { Accordion as AccordionPrimitive } from "radix-ui";

import { useSession } from "@/components/session/SessionProvider";
import { ContentCard } from "@/components/metronic/content-card";
import { PageHeader } from "@/components/metronic/page-header";
import { QuotationDialog } from "@/components/quotation/quotation-dialog";
import { ProposalSummary } from "@/components/sales-proposal/proposal-summary";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  categoryLabel,
  categoryProgress,
  orderedCategories,
} from "@/lib/e-procurement-approval";
import { formatRupiah } from "@/lib/format-rupiah";
import { normalizeStatus, statusTone } from "@/lib/e-procurement-status";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { groupQuotationItems } from "@/lib/quotation";
import { SALES_PROPOSAL_SOURCE, type SalesProposal } from "@/lib/sales-proposal";
import { formatSegmen } from "@/lib/segmen";

type Claim = {
  group: string;
  fullName: string;
  takenAt?: string | null;
  draftingStartedAt: string | null;
};

type Item = {
  id?: string;
  merek?: string;
  kategori?: string;
  subKategori?: string;
  spesifikasi?: string;
  qty?: number | string;
  paguPerItem?: number | string;
  hargaTayang?: number | string;
  linkInaproc?: string;
  linkEcom?: string;
  statusBarangAdmin?: string;
  tayangInaprocAdmin?: string;
  catatanAdminItem?: string;
  perusahaanAdminItem?: string;
  vendorAdminItem?: string;
  realisasiPengajuan?: number | string;
};

type Detail = {
  requestId: string;
  requestor?: string;
  pemohon?: string;
  segmen?: string;
  lokasi?: string;
  tanggalSubmit?: string;
  deadlineUsulan?: string;
  statusUsulan?: string | null;
  takenByAdminName?: string | null;
  takenAt?: string | null;
  draftingStartedAt?: string | null;
  categoryStatuses?: Record<string, string>;
  claims?: Claim[];
  items?: Item[];
  source?: string;
  usulanSales?: SalesProposal;
};

type DetailResponse = {
  data: Detail;
};

const APPROVAL_ROLES = ["SUPERADMIN", "ADMIN"];

const CATEGORY_GRID = "grid-cols-2 sm:grid-cols-[minmax(0,2fr)_0.7fr_0.7fr_minmax(0,2fr)_auto]";

type DetailResult = {
  key: string;
  detail: Detail | null;
  error: string | null;
};

export default function ApprovalEProcurementDetailPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const { user, loading: sessionLoading } = useSession();
  const allowed = !!user && APPROVAL_ROLES.includes(user.role);

  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<DetailResult | null>(null);
  const [showQuotation, setShowQuotation] = useState(false);

  const requestKey = `${requestId}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const detail = loading ? null : (result?.detail ?? null);
  const error = loading ? null : (result?.error ?? null);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();

    fetch(`/api/e-procurement/requests/${encodeURIComponent(requestId)}/detail`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Gagal memuat request");
        return json as DetailResponse;
      })
      .then((json) => {
        setResult({
          key: requestKey,
          detail: json.data,
          error: null,
        });
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setResult({
          key: requestKey,
          detail: null,
          error: e instanceof Error ? e.message : "Gagal memuat request",
        });
      });

    return () => controller.abort();
  }, [allowed, requestId, requestKey]);

  const categories = useMemo(() => {
    if (!detail) return [];
    const statuses = detail.categoryStatuses ?? {};
    const items = detail.items ?? [];
    const claims = detail.claims ?? [];
    return orderedCategories(statuses).map((group) => {
      const groupItems = items.filter((it) => it.kategori === group);
      return {
        group,
        status: statuses[group],
        items: groupItems,
        totalQty: groupItems.reduce((sum, it) => sum + (Number(it.qty) || 0), 0),
        claim: claims.find((c) => c.group === group) ?? null,
      };
    });
  }, [detail]);

  const quotationGroups = useMemo(() => groupQuotationItems(detail?.items ?? []), [detail]);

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
        description="Halaman approval hanya untuk Superadmin dan Admin."
      />
    );
  }

  const crumbs = [
    { label: "Approval E-Procurement", href: "/approval-eprocurement" },
    { label: requestId },
  ];

  if (loading && !detail) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Memuat detail" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="min-h-screen bg-blue-50">
        <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6">
          <PageHeader title="Detail Approval" breadcrumbs={crumbs} backHref="/approval-eprocurement" />
          <ErrorNotice
            message={error ?? "Request tidak ditemukan"}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        </div>
      </div>
    );
  }

  const progress = categoryProgress(detail.categoryStatuses ?? {});
  // Usulan tanpa request: tidak ada barang yang dikerjakan Admin.
  const proposalOnly = detail.source === SALES_PROPOSAL_SOURCE;

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6">
        <PageHeader
          title="Detail Request"
          description={
            proposalOnly ? "Usulan yang disusun Sales." : "Progres setiap kategori barang pada request ini."
          }
          breadcrumbs={crumbs}
          backHref="/approval-eprocurement"
          actions={
            proposalOnly ? null : (
            <div className="flex flex-col items-end gap-1">
              <Button type="button" onClick={() => setShowQuotation(true)} disabled={quotationGroups.length === 0}>
                <FileText className="size-4" aria-hidden />
                Generate PDF
              </Button>
              {quotationGroups.length === 0 ? (
                <span className="text-xs text-slate-500">Belum ada barang Done yang punya penyedia</span>
              ) : null}
            </div>
            )
          }
        />

        {showQuotation ? (
          <QuotationDialog request={detail} groups={quotationGroups} onClose={() => setShowQuotation(false)} />
        ) : null}

        <ContentCard>
          <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-extrabold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                {detail.requestId}
              </h2>
              {proposalOnly ? null : (
                <StatusBadge tone={statusTone(detail.statusUsulan)}>
                  {normalizeStatus(detail.statusUsulan)}
                </StatusBadge>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-px border-t border-slate-200 bg-slate-200 sm:grid-cols-3">
            <Fact label="Tanggal masuk" value={fmtDateTime(detail.tanggalSubmit)} />
            <Fact label="Deadline usulan" value={fmtDate(detail.deadlineUsulan)} />
            <Fact label="Requestor" value={detail.requestor || "-"} />
            <Fact label="Pemohon" value={detail.pemohon || "-"} />
            <Fact label="Segmen" value={formatSegmen(detail.segmen)} />
            <Fact label="Lokasi" value={detail.lokasi || "-"} />
          </dl>
        </ContentCard>

        {detail.usulanSales ? (
          <ProposalSummary requestId={detail.requestId} proposal={detail.usulanSales} />
        ) : null}

        {proposalOnly ? null : (
        <ContentCard>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-sm font-extrabold tracking-tight text-slate-900">Progres kategori</h2>
              <p className="text-xs text-slate-500">
                {progress.closed} dari {progress.total} kategori selesai (Done atau Cancel)
              </p>
            </div>
            <div className="flex w-full items-center gap-3 sm:w-64">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-indigo-600"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <span className="text-sm font-bold text-slate-700 tabular-nums">{progress.percent}%</span>
            </div>
          </div>

          {categories.length === 0 ? (
            <EmptyState title="Belum ada kategori" description="Request ini belum memiliki barang." />
          ) : (
            <div>
              <div className={`hidden border-b border-slate-100 px-5 py-2.5 text-xs font-semibold text-slate-500 sm:grid sm:px-6 ${CATEGORY_GRID}`}>
                <span>Kategori</span>
                <span>Barang</span>
                <span>Total qty</span>
                <span>Dikerjakan oleh</span>
                <span>Status</span>
              </div>
              <AccordionPrimitive.Root type="multiple" className="divide-y divide-slate-100">
              {categories.map((cat) => (
                <AccordionPrimitive.Item key={cat.group} value={cat.group} className="px-5 sm:px-6">
                  <AccordionPrimitive.Header className="flex">
                    <AccordionPrimitive.Trigger className="group flex w-full items-center gap-3 py-4 text-left transition-colors hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      <div className={`grid min-w-0 flex-1 gap-x-3 gap-y-1.5 text-sm sm:items-center ${CATEGORY_GRID}`}>
                        <span className="truncate font-bold text-slate-800">
                          {categoryLabel(cat.group)}
                        </span>
                        <span className="text-xs text-slate-600 tabular-nums">
                          <span className="text-slate-400 sm:hidden">Barang: </span>
                          {cat.items.length}
                        </span>
                        <span className="text-xs text-slate-600 tabular-nums">
                          <span className="text-slate-400 sm:hidden">Total qty: </span>
                          {cat.totalQty}
                        </span>
                        <span className="truncate text-xs text-slate-600">
                          {cat.claim ? (
                            <>
                              <span className="font-semibold text-slate-800">{cat.claim.fullName}</span>
                              {cat.claim.takenAt || cat.claim.draftingStartedAt
                                ? `, sejak ${fmtDateTime(cat.claim.takenAt ?? cat.claim.draftingStartedAt)}`
                                : null}
                            </>
                          ) : (
                            "Belum dikerjakan"
                          )}
                        </span>
                        <span>
                          <StatusBadge tone={statusTone(cat.status)}>
                            {normalizeStatus(cat.status)}
                          </StatusBadge>
                        </span>
                      </div>
                      <ChevronIcon />
                    </AccordionPrimitive.Trigger>
                  </AccordionPrimitive.Header>

                  <AccordionPrimitive.Content className="overflow-hidden pb-4 data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
                    {cat.items.length === 0 ? (
                      <p className="text-sm text-slate-500">Tidak ada barang di kategori ini.</p>
                    ) : (
                      <ul className="grid gap-3">
                        {cat.items.map((it, idx) => (
                          <li
                            key={it.id ?? `${cat.group}-${idx}`}
                            className="rounded-xl border border-slate-200 bg-white px-5 py-4"
                          >
                            <p className="text-[11px] text-slate-500">Nama Merek</p>
                            <p
                              className="mt-0.5 truncate text-sm font-bold text-slate-800"
                              title={it.merek || undefined}
                            >
                              {it.merek || "-"}
                            </p>

                            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-[11px] sm:grid-cols-4 lg:grid-cols-5">
                              <ItemField label="Kategori" value={it.kategori?.replace(/_/g, " ")} />
                              <ItemField label="Sub kategori" value={it.subKategori} />
                              <ItemField label="Spesifikasi" value={it.spesifikasi} />
                              <ItemField label="Pagu Per Item" value={formatRupiah(it.paguPerItem)} />
                              <ItemField label="Harga tayang" value={formatRupiah(it.hargaTayang)} />
                              <ItemField label="Status barang" value={it.statusBarangAdmin || "Masuk"} />
                              <ItemField label="Penyedia" value={it.perusahaanAdminItem} />
                              <ItemField label="Vendor" value={it.vendorAdminItem} />
                              <ItemField label="Link Inaproc" value={<ItemLink href={it.linkInaproc} />} />
                              <ItemField label="Link E-Commerce" value={<ItemLink href={it.linkEcom} />} />
                              <ItemField label="Tayang Inaproc" value={it.tayangInaprocAdmin} />
                              <ItemField label="Kuantitas Pengajuan" value={it.qty} />
                              <ItemField
                                label="Realisasi Pengajuan"
                                value={
                                  it.realisasiPengajuan === "" || it.realisasiPengajuan == null
                                    ? "-"
                                    : Number(it.realisasiPengajuan).toLocaleString("id-ID")
                                }
                              />
                              <ItemField label="Total Harga Request" value={totalHarga(it.paguPerItem, it.qty)} />
                              <ItemField label="Total Harga Aktual" value={totalHarga(it.realisasiPengajuan, it.hargaTayang)} />
                              <div className="col-span-2 sm:col-span-4 lg:col-span-5">
                                <dt className="text-slate-500">Catatan barang</dt>
                                <dd className="mt-0.5 min-h-10 rounded-md border border-slate-200 bg-slate-50/60 px-2.5 py-2 leading-relaxed whitespace-pre-wrap text-slate-700">
                                  {it.catatanAdminItem || "-"}
                                </dd>
                              </div>
                            </dl>
                          </li>
                        ))}
                      </ul>
                    )}
                  </AccordionPrimitive.Content>
                </AccordionPrimitive.Item>
              ))}
              </AccordionPrimitive.Root>
            </div>
          )}
        </ContentCard>
        )}

        <p className="text-xs text-slate-500">
          Halaman ini tidak mengubah status request.
        </p>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-white px-4 py-3.5">
      <dt className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">{label}</dt>
      <dd
        className="mt-0.5 truncate text-sm font-semibold text-slate-800"
        title={typeof value === "string" ? value : undefined}
      >
        {value}
      </dd>
    </div>
  );
}

function ItemField({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd
        className="mt-0.5 truncate font-semibold text-slate-700"
        title={typeof value === "string" ? value : undefined}
      >
        {value || "-"}
      </dd>
    </div>
  );
}

function ChevronIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-4 shrink-0 text-slate-400 transition-transform duration-200 group-data-[state=open]:rotate-180"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function totalHarga(a: unknown, b: unknown): string {
  if (a === "" || a === null || a === undefined) return "-";
  if (b === "" || b === null || b === undefined) return "-";
  const x = Number(a);
  const y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return "-";
  return formatRupiah(x * y);
}

function ItemLink({ href }: { href?: string }) {
  if (!href) return <span className="text-slate-400">-</span>;
  // Tautan berasal dari input pengguna; hanya http(s) yang dirender sebagai anchor.
  if (!/^https?:\/\//i.test(href.trim())) {
    return <span className="text-slate-400">Tautan tidak valid</span>;
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="inline-flex items-center gap-1 font-semibold text-indigo-600 underline-offset-2 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      Buka
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}
