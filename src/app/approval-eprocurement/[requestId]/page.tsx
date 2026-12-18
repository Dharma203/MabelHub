"use client";

import { isLeaderRole } from "@/lib/roles";
import { useEffect, useMemo, useState } from "react";
import { useParams, usePathname } from "next/navigation";
import { ExternalLink, FileText, Loader2, Pencil, Save, ShieldAlert } from "lucide-react";
import { Accordion as AccordionPrimitive } from "radix-ui";

import { FinalStatusCard } from "@/components/approval/final-status-card";
import { useSession } from "@/components/session/SessionProvider";
import { ContentCard } from "@/components/metronic/content-card";
import { DrawerFormRow } from "@/components/metronic/drawer";
import { PageHeader } from "@/components/metronic/page-header";
import { QuotationDialog } from "@/components/quotation/quotation-dialog";
import { MoneyInput } from "@/components/sales-proposal/money-input";
import { ProposalSummary } from "@/components/sales-proposal/proposal-summary";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { StatusBadge } from "@/components/ui/status-badge";
import { ProductPhotoThumb } from "@/components/ui/product-photo-thumb";
import { Textarea } from "@/components/ui/textarea";
import { Toast } from "@/components/Toast";
import { APPROVAL_ROLES } from "@/lib/approval-edit";
import {
  categoryLabel,
  categoryProgress,
  groupBySubKategori,
  orderedCategories,
} from "@/lib/e-procurement-approval";
import { formatRupiah } from "@/lib/format-rupiah";
import { itemStatusTone, normalizeStatus, statusTone } from "@/lib/e-procurement-status";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { normalizeBrandKey } from "@/lib/eproc-product-fields";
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
  createdBy?: { role?: string };
  pemohon?: string;
  segmen?: string;
  lokasi?: string;
  tanggalSubmit?: string;
  deadlineUsulan?: string;
  statusUsulan?: string | null;
  statusAkhir?: string | null;
  takenByAdminName?: string | null;
  takenAt?: string | null;
  draftingStartedAt?: string | null;
  categoryStatuses?: Record<string, string>;
  claims?: Claim[];
  items?: Item[];
  source?: string;
  usulanSales?: SalesProposal;
  brandPhotos?: Record<string, string>;
  brandThumbs?: Record<string, string>;
};

type DetailResponse = {
  data: Detail;
};

const CATEGORY_GRID = "grid-cols-2 sm:grid-cols-[minmax(0,2fr)_0.7fr_0.7fr_minmax(0,2fr)_auto]";

type DetailResult = {
  key: string;
  detail: Detail | null;
  error: string | null;
};

export default function ApprovalEProcurementDetailPage() {
  const { requestId } = useParams<{ requestId: string }>();
  // Halaman ini juga dipakai portal QMS Leader dan MPMS; tombol kembali mengikuti portal asalnya.
  const pathname = usePathname();
  const inMpms = pathname.startsWith("/mpms/");
  const listHref = inMpms
    ? "/mpms/persetujuan"
    : pathname.startsWith("/qms/leader/approval-usulan")
    ? "/qms/leader/approval-usulan"
    : pathname.startsWith("/qms/leader/")
      ? "/qms/leader/approval-menunggu"
      : "/approval-eprocurement";
  const { user, loading: sessionLoading } = useSession();
  const allowed = !!user && APPROVAL_ROLES.includes(user.role);

  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<DetailResult | null>(null);
  const [showQuotation, setShowQuotation] = useState(false);
  const [toast, setToast] = useState("");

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

  /** Terapkan hasil simpan tanpa memuat ulang, supaya kategori yang terbuka tidak tertutup. */
  function patchDetail(patch: (detail: Detail) => Partial<Detail>, message: string) {
    setResult((r) => (r?.detail ? { ...r, detail: { ...r.detail, ...patch(r.detail) } } : r));
    setToast(message);
  }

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

  const crumbs = [
    { label: inMpms ? "Persetujuan Procurement" : "Approval E-Procurement", href: listHref },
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
          <PageHeader title="Detail Approval" breadcrumbs={crumbs} backHref={listHref} />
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
          backHref={listHref}
          actions={
            // Surat penawaran Admin tidak dibuat Leader (API-nya khusus Admin).
            proposalOnly || isLeaderRole(user.role) ? null : (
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
          <ProposalSummary
            requestId={detail.requestId}
            proposal={detail.usulanSales}
            onSaved={(usulanSales) => patchDetail(() => ({ usulanSales }), "Penawaran disimpan")}
          />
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
                      <div className="grid gap-6 pt-1">
                        {groupBySubKategori(cat.items).map((group) => (
                          <section key={group.subKategori} aria-label={`Sub kategori ${group.subKategori}`}>
                            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                              <h3 className="text-sm font-bold text-slate-800">{group.subKategori}</h3>
                              <p className="text-xs text-slate-500 tabular-nums">
                                {group.items.length} barang · {group.totalQty} unit
                              </p>
                            </div>
                            <ul className="grid gap-4">
                              {group.items.map((it, idx) => (
                                <ItemCard
                                  key={it.id ?? `${cat.group}-${group.subKategori}-${idx}`}
                                  number={idx + 1}
                                  requestId={detail.requestId}
                                  item={it}
                                  photo={{
                                    full: detail.brandPhotos?.[normalizeBrandKey(it.merek ?? "")],
                                    thumb: detail.brandThumbs?.[normalizeBrandKey(it.merek ?? "")],
                                  }}
                                  onSaved={(saved) =>
                                    patchDetail(
                                      (d) => ({ items: d.items?.map((x) => (x.id === saved.id ? { ...x, ...saved } : x)) }),
                                      "Perubahan barang disimpan",
                                    )
                                  }
                                />
                              ))}
                            </ul>
                          </section>
                        ))}
                      </div>
                    )}
                  </AccordionPrimitive.Content>
                </AccordionPrimitive.Item>
              ))}
              </AccordionPrimitive.Root>
            </div>
          )}
        </ContentCard>
        )}

        {proposalOnly ? null : (
          <FinalStatusCard
            requestId={detail.requestId}
            statusUsulan={detail.statusUsulan}
            statusAkhir={detail.statusAkhir ?? ""}
            allItemsDone={
              !!detail.items?.length &&
              detail.items.every((it) => it.statusBarangAdmin?.toLowerCase() === "done")
            }
            onSaved={(statusAkhir) => patchDetail(() => ({ statusAkhir }), "Status akhir disimpan")}
          />
        )}
      </div>
      {toast ? <Toast key={toast} message={toast} onDone={() => setToast("")} /> : null}
    </div>
  );
}

type ItemDraft = {
  paguPerItem: number | "";
  hargaTayang: number | "";
  realisasiPengajuan: number | "";
  catatanAdminItem: string;
};

const toAmount = (v: number | string | undefined): number | "" => (v === "" || v == null ? "" : Number(v));

/** Satu barang request. Pagu, harga tayang, realisasi, dan catatan bisa dikoreksi lewat tombol Ubah. */
function ItemCard({
  number,
  requestId,
  item,
  photo,
  onSaved,
}: {
  number: number;
  requestId: string;
  item: Item;
  photo: { full?: string; thumb?: string };
  onSaved: (saved: Item) => void;
}) {
  // null = mode baca.
  const [draft, setDraft] = useState<ItemDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const current: ItemDraft = draft ?? {
    paguPerItem: toAmount(item.paguPerItem),
    hargaTayang: toAmount(item.hargaTayang),
    realisasiPengajuan: toAmount(item.realisasiPengajuan),
    catatanAdminItem: item.catatanAdminItem ?? "",
  };
  const set = (patch: Partial<ItemDraft>) => setDraft({ ...current, ...patch });
  const fieldId = (key: keyof ItemDraft) => `item-${item.id}-${key}`;
  const cardTitle = [
    `${number}. ${item.subKategori || "Produk"}`,
    item.merek || "-",
    `${item.qty ?? 0} unit`,
  ].join(" · ");

  function cancel() {
    setDraft(null);
    setError("");
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(requestId)}/approval`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: { id: item.id, ...current } }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { item: Item }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan perubahan");
      setDraft(null);
      onSaved(json.data.item);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan perubahan");
    } finally {
      setSaving(false);
    }
  }

  const amountField = (key: Exclude<keyof ItemDraft, "catatanAdminItem">, label: string) => (
    <DrawerFormRow label={label} htmlFor={fieldId(key)}>
      <MoneyInput
        id={fieldId(key)}
        showZero
        placeholder="0"
        value={current[key]}
        disabled={saving}
        onChange={(v) => set({ [key]: v })}
      />
    </DrawerFormRow>
  );

  return (
    <li className="rounded-xl border border-slate-200 bg-white px-5 py-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className="truncate text-sm font-bold text-slate-800"
            title={cardTitle}
          >
            {cardTitle}
          </p>
        </div>
        {draft ? null : (
          <Button
            type="button"
            variant="outline"
            onClick={() => setDraft(current)}
            aria-label={`Ubah ${item.merek || "barang"}`}
          >
            <Pencil className="size-4" aria-hidden />
            Ubah
          </Button>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-[11px] sm:grid-cols-4 lg:grid-cols-5">
        <ItemField label="Kategori" value={item.kategori ? categoryLabel(item.kategori) : undefined} />
        <ItemField label="Spesifikasi" value={item.spesifikasi} />
        <ItemField
          label="Foto Produk"
          value={
            <ProductPhotoThumb
              full={photo.full}
              thumb={photo.thumb}
              alt={`foto produk ${item.merek ?? ""}`.trim()}
            />
          }
        />
        {draft ? null : (
          <>
            <ItemField label="Pagu Per Item" value={formatRupiah(item.paguPerItem)} />
            <ItemField label="Harga tayang" value={formatRupiah(item.hargaTayang)} />
          </>
        )}
        <ItemField
          label="Status barang"
          value={
            <StatusBadge tone={itemStatusTone(item.statusBarangAdmin)}>{item.statusBarangAdmin || "Masuk"}</StatusBadge>
          }
        />
        <ItemField label="Penyedia" value={item.perusahaanAdminItem} />
        <ItemField label="Vendor" value={item.vendorAdminItem} />
        <ItemField label="Link Inaproc" value={<ItemLink href={item.linkInaproc} />} />
        <ItemField label="Link E-Commerce" value={<ItemLink href={item.linkEcom} />} />
        <ItemField label="Tayang Inaproc" value={item.tayangInaprocAdmin} />
        <ItemField label="Kuantitas Pengajuan" value={item.qty} />
        {draft ? null : (
          <ItemField
            label="Realisasi Pengajuan"
            value={current.realisasiPengajuan === "" ? "-" : current.realisasiPengajuan.toLocaleString("id-ID")}
          />
        )}
        <ItemField label="Total Harga Request" value={totalHarga(current.paguPerItem, item.qty)} />
        <ItemField label="Total Harga Aktual" value={totalHarga(current.realisasiPengajuan, current.hargaTayang)} />
        {draft ? null : (
          <div className="col-span-2 sm:col-span-4 lg:col-span-5">
            <dt className="text-slate-500">Catatan barang</dt>
            <dd className="mt-0.5 min-h-10 rounded-md border border-slate-200 bg-slate-50/60 px-2.5 py-2 leading-relaxed whitespace-pre-wrap text-slate-700">
              {item.catatanAdminItem || "-"}
            </dd>
          </div>
        )}
      </dl>

      {draft ? (
        <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
          {amountField("paguPerItem", "Pagu Per Item (Rp)")}
          {amountField("hargaTayang", "Harga Tayang (Rp)")}
          {amountField("realisasiPengajuan", "Realisasi Pengajuan")}
          <div className="sm:col-span-3">
            <DrawerFormRow label="Catatan barang" htmlFor={fieldId("catatanAdminItem")}>
              <Textarea
                id={fieldId("catatanAdminItem")}
                rows={3}
                placeholder="Tulis catatan barang"
                value={current.catatanAdminItem}
                disabled={saving}
                onChange={(e) => set({ catatanAdminItem: e.target.value })}
              />
            </DrawerFormRow>
          </div>
          {error ? <ErrorNotice className="sm:col-span-3" message={error} /> : null}
          <div className="flex justify-end gap-2 sm:col-span-3">
            <Button type="button" variant="outline" disabled={saving} onClick={cancel}>
              Batal
            </Button>
            <Button type="button" disabled={saving} onClick={() => void save()}>
              {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
              Simpan
            </Button>
          </div>
        </div>
      ) : null}
    </li>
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
