"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ExternalLink,
  Loader2,
  Package,
  PauseCircle,
  Pencil,
  PlayCircle,
  SearchX,
  XCircle,
} from "lucide-react";

import { useSession } from "@/components/session/SessionProvider";
import { formatRibuan, formatRupiah } from "@/lib/format-rupiah";
import { Toast } from "@/components/Toast";
import { ProductPhotoThumb } from "@/components/ui/product-photo-thumb";
import { normalizeBrandKey } from "@/lib/eproc-product-fields";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PageHeader } from "@/components/metronic/page-header";
import { ContentCard } from "@/components/metronic/content-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ElapsedHours } from "@/components/ui/elapsed-hours";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { isRecord } from "@/lib/json";
import { formatSegmen } from "@/lib/segmen";
import { normalizeStatus, statusTone } from "@/lib/e-procurement-status";

/** Total rupiah dari dua faktor; "-" bila salah satu belum diisi. */
function totalHarga(a: unknown, b: unknown): string {
  if (a === "" || a === null || a === undefined) return "-";
  if (b === "" || b === null || b === undefined) return "-";
  const x = Number(a);
  const y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return "-";
  return formatRupiah(x * y);
}

type Item = {
  id?: string;
  merek?: string;
  /** Group pemetaan kategori_mappings, dihitung server dari subKategori. */
  kategori?: string;
  subKategori?: string;
  spesifikasi?: string;
  qty?: number | string;
  paguPerItem?: number | string;
  hargaTayang?: number | string;
  linkInaproc?: string;
  linkEcom?: string;
  // Field pengerjaan admin (dulu hanya ada di /rekapitulasi-response).
  statusBarangAdmin?: string;
  tayangInaprocAdmin?: string;
  catatanAdminItem?: string;
  perusahaanAdminItem?: string;
  /** Vendor supplier yang dipilih setelah penyedia (perusahaanAdminItem) ditentukan. */
  vendorAdminItem?: string;
  tanggalProses?: string | Date | null;
  tanggalDone?: string | Date | null;
  realisasiPengajuan?: number | string;
};

type Detail = {
  requestId: string;
  requestor?: string;
  pemohon?: string;
  segmen?: string;
  lokasi?: string;
  catatan?: string;
  tanggalSubmit?: string | Date;
  deadlineUsulan?: string | Date;
  statusUsulan?: string | null;
  viewerStatus?: string | null;
  statusAkhir?: string | null;
  draftingStartedAt?: string | Date | null;
  takenByAdminName?: string | null;
  takenAt?: string | Date | null;
  items?: Item[];
  /** Foto per merek (kunci: nama merek dinormalkan). */
  brandPhotos?: Record<string, string>;
  brandThumbs?: Record<string, string>;
  // Dikirim balik apa adanya saat menyimpan barang agar data kontrak tidak terhapus.
  perusahaan?: string;
  tanggalKontrak?: string;
  nominalKontrak?: number | string;
  tanggalPembayaran?: string;
  nominalPembayaran?: number | string;
  /** Specialist yang hanya melihat sebagai PIC backup, belum memegang kategori apa pun. */
  viewOnly?: boolean;
  /** Kategori yang barangnya boleh diubah; null = semua. */
  editableGroups?: string[] | null;
  backupActions?: BackupAction[];
};

type BackupAction = {
  group: string;
  type: "take" | "takeover";
  allowed: boolean;
  holder: string | null;
  availableAt: string | null;
};

type Action = "Hold" | "Cancel" | "Drafting";

const CONFIRM: Record<
  "Hold" | "Cancel",
  { title: string; message: string; confirmText: string; success: string }
> = {
  Hold: {
    title: "Tahan request ini?",
    message:
      "Status berubah menjadi Hold. Request tetap tampil di antrean dan bisa dilanjutkan lagi kapan saja.",
    confirmText: "Hold",
    success: "Request ditahan.",
  },
  Cancel: {
    title: "Batalkan request ini?",
    message:
      "Status berubah menjadi Cancel dan request keluar dari antrean. Status ini tidak bisa dibuka kembali.",
    confirmText: "Cancel",
    success: "Request dibatalkan.",
  },
};

export default function EProcurementDetailPage() {
  const params = useParams<{ requestId: string }>();
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();

  const requestId = useMemo(() => {
    const raw = params?.requestId;
    const value = Array.isArray(raw) ? raw[0] : raw;
    return value ? decodeURIComponent(value) : "";
  }, [params]);

  const [row, setRow] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<Action | null>(null);
  const [confirming, setConfirming] = useState<"Hold" | "Cancel" | null>(null);
  const [toast, setToast] = useState("");
  const [claiming, setClaiming] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftItems, setDraftItems] = useState<Item[]>([]);
  const [saving, setSaving] = useState(false);
  // Opsi pengerjaan diambil sekali saat mulai mengubah, sama seperti halaman rekapitulasi.
  const [vendors, setVendors] = useState<string[]>([]);
  // Vendor supplier per penyedia: { "MABEL SOLUSI MANDIRI": ["PT ...", ...] }.
  const [supplierVendors, setSupplierVendors] = useState<Record<string, string[]>>({});
  const loadingVendors = useRef(new Set<string>());
  const loadedVendors = useRef(new Set<string>());
  const [itemStatuses, setItemStatuses] = useState<string[]>([]);
  const [statusAkhirOptions, setStatusAkhirOptions] = useState<string[]>([]);
  // null = ikut nilai server; string = pilihan yang belum disimpan.
  const [approvalDraft, setApprovalDraft] = useState<string | null>(null);
  const [savingApproval, setSavingApproval] = useState(false);
  // Jam server + selisih ke jam lokal, supaya durasi tidak bergantung jam mesin.
  const [serverOffset, setServerOffset] = useState(0);
  const [nowMs, setNowMs] = useState(0);

  const isAdmin =
    user?.role === "SUPERADMIN" ||
    user?.role === "ADMIN" ||
    user?.role === "ADMIN_SPECIALIST";

  useEffect(() => {
    if (!sessionLoading && user && !isAdmin) router.replace("/dashboard-request");
  }, [sessionLoading, user, isAdmin, router]);

  const load = useCallback(async () => {
    if (!requestId) return;
    try {
      const res = await fetch(
        `/api/e-procurement/requests/${encodeURIComponent(requestId)}/detail`,
        { cache: "no-store", credentials: "include" },
      );
      const json = (await res.json().catch(() => ({}))) as {
        data?: Detail;
        serverNow?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Gagal memuat request");
      setRow(json.data ?? null);
      const serverNow = new Date(json.serverNow ?? 0).getTime();
      setServerOffset(Number.isFinite(serverNow) ? serverNow - Date.now() : 0);
      setNowMs(serverNow || Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat request");
      setRow(null);
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    if (sessionLoading || !user) return;
    void load();
  }, [sessionLoading, user, load]);

  useEffect(() => {
    if (sessionLoading || !user) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/parameters", {
          cache: "no-store",
          signal: controller.signal,
        });
        const json = (await res.json()) as {
          data?: {
            perusahaan?: string[];
            status_keputusan?: string[];
            status_akhir?: string[];
          };
        };
        setVendors(json.data?.perusahaan ?? []);
        setItemStatuses(json.data?.status_keputusan ?? []);
        setStatusAkhirOptions(
          (json.data?.status_akhir ?? []).filter((value) => {
            const low = value.toLowerCase();
            return (
              low.includes("rilis kontrak") ||
              low.includes("barang terkirim ke user") ||
              low.includes("terbit bast")
            );
          }),
        );
      } catch {
        // Opsi gagal dimuat: select tetap tampil dengan nilai yang tersimpan.
      }
    })();
    return () => controller.abort();
  }, [sessionLoading, user]);

  /** Muat ulang manual (tombol Coba lagi), bukan dari dalam effect. */
  const retry = () => {
    setLoading(true);
    setError("");
    void load();
  };

  // Durasi bertambah tiap menit tanpa memuat ulang halaman.
  useEffect(() => {
    if (!row?.draftingStartedAt) return;
    const timer = setInterval(() => setNowMs(Date.now() + serverOffset), 60_000);
    return () => clearInterval(timer);
  }, [row?.draftingStartedAt, serverOffset]);

  const status = normalizeStatus(row?.viewerStatus ?? row?.statusUsulan);
  const items = row?.items ?? [];
  const startedAt = row?.draftingStartedAt ?? null;
  // "Proses" = status lama admin-response untuk barang yang sedang dikerjakan.
  const isWorking = status === "Drafting" || status === "Proses";
  const canAct = !row?.viewOnly;
  const canHold = canAct && isWorking;
  const canResume = canAct && status === "Hold";
  const canCancel = canAct && (status === "Masuk" || isWorking || status === "Hold");
  const canEditItems = canAct && isWorking;
  const allItemsDone =
    items.length > 0 &&
    items.every((it) => (it.statusBarangAdmin || "").toLowerCase() === "done");
  const approvalValue = approvalDraft ?? row?.statusAkhir ?? "";
  const approvalDirty =
    approvalDraft !== null && approvalDraft !== (row?.statusAkhir ?? "");
  const akhirOptions =
    approvalValue && !statusAkhirOptions.includes(approvalValue)
      ? [...statusAkhirOptions, approvalValue]
      : statusAkhirOptions;

  async function submit(action: Action) {
    if (busy) return;
    try {
      setError("");
      setBusy(action);
      const path = `/api/e-procurement/requests/${encodeURIComponent(requestId)}/status`;
      const body = JSON.stringify({ status: action });
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body,
      });
      const json = (await res.json().catch(() => ({}))) as { data?: Detail; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Gagal mengubah status");

      if (json.data) setRow((prev) => ({ ...(prev ?? {}), ...json.data } as Detail));
      setToast(
        action === "Drafting" ? "Drafting dilanjutkan." : CONFIRM[action].success,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengubah status");
    } finally {
      setBusy(null);
      setConfirming(null);
    }
  }

  /** Ambil kategori sebagai PIC backup, atau ambil alih dari pemegang saat ini. */
  async function claimAsBackup(action: BackupAction) {
    if (claiming) return;
    const label = action.group.replace(/_/g, " ");
    if (
      action.type === "takeover" &&
      !window.confirm(`Ambil alih ${label} dari ${action.holder}? Tercatat di riwayat.`)
    ) {
      return;
    }
    try {
      setError("");
      setClaiming(action.group);
      const res = await fetch(
        `/api/e-procurement/requests/${encodeURIComponent(requestId)}/takeover`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ group: action.group }),
        },
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Gagal mengambil kategori");
      setToast(`${label} sekarang Anda kerjakan.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengambil kategori");
    } finally {
      setClaiming(null);
    }
  }

  function startEdit() {
    if (!row) return;
    setDraftItems((row.items ?? []).map((it) => ({ ...it })));
    for (const item of row.items ?? []) {
      if (item.perusahaanAdminItem) void loadSupplierVendors(item.perusahaanAdminItem);
    }
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setDraftItems([]);
  }

  function patchItem(index: number, patch: Partial<Item>) {
    setDraftItems((prev) =>
      prev.map((it, i) => (i === index ? { ...it, ...patch } : it)),
    );
  }

  /** Opsi vendor = `name` pada koleksi supplier untuk penyedia yang dipilih. */
  const loadSupplierVendors = useCallback(async (company: string) => {
    const key = company.trim();
    if (!key || loadedVendors.current.has(key) || loadingVendors.current.has(key)) {
      return;
    }
    loadingVendors.current.add(key);
    try {
      const params = new URLSearchParams({ perusahaan: key, pageSize: "100" });
      const res = await fetch(`/api/supplier?${params.toString()}`, {
        cache: "no-store",
        credentials: "include",
      });
      const json: unknown = await res.json().catch(() => null);
      const rows = isRecord(json) && Array.isArray(json.data) ? json.data : [];
      const names = Array.from(
        new Set(
          rows.flatMap((row) =>
            isRecord(row) && typeof row.name === "string" ? [row.name] : [],
          ),
        ),
      );
      setSupplierVendors((prev) => ({ ...prev, [key]: names }));
      loadedVendors.current.add(key);
    } catch {
      // Gagal memuat: dropdown kosong, nilai vendor yang tersimpan tetap tampil.
    } finally {
      loadingVendors.current.delete(key);
    }
  }, []);

  /** Satu bentuk payload untuk admin-response: field non-item dikirim apa adanya
   *  karena route mengosongkan kontrak/keuangan bila nilainya tidak ikut. */
  async function putAdminResponse(itemsToSave: Item[], statusAkhir: string) {
    if (!row) throw new Error("Request belum dimuat");
    const res = await fetch(
      `/api/e-procurement/requests/${encodeURIComponent(requestId)}/admin-response`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          perusahaan: row.perusahaan ?? "",
          statusAkhir,
          tanggalKontrak: row.tanggalKontrak ?? "",
          nominalKontrak: row.nominalKontrak ?? 0,
          tanggalPembayaran: row.tanggalPembayaran ?? "",
          nominalPembayaran: row.nominalPembayaran ?? 0,
          items: itemsToSave,
        }),
      },
    );
    const json = (await res.json().catch(() => ({}))) as {
      data?: Detail;
      error?: string;
    };
    if (!res.ok) throw new Error(json.error ?? "Gagal menyimpan");

    // admin-response menulis status lama "Proses"; alur halaman ini memakai Drafting.
    if (json.data?.statusUsulan === "Proses") {
      await fetch(
        `/api/e-procurement/requests/${encodeURIComponent(requestId)}/status`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ status: "Drafting" }),
        },
      );
    }
    return json;
  }

  async function saveItems() {
    if (!row) return;
    try {
      setSaving(true);
      setError("");
      await putAdminResponse(draftItems, row.statusAkhir ?? "");
      setEditing(false);
      setDraftItems([]);
      setToast("Pengerjaan barang tersimpan.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan barang");
    } finally {
      setSaving(false);
    }
  }

  async function saveApproval() {
    if (!row) return;
    try {
      setSavingApproval(true);
      setError("");
      await putAdminResponse(row.items ?? [], approvalValue);
      setApprovalDraft(null);
      setToast("Status akhir tersimpan.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan status akhir");
    } finally {
      setSavingApproval(false);
    }
  }

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6">
        <PageHeader
          title="Detail Request"
          backHref="/e-procurement-response"
          breadcrumbs={[
            { label: "Request E-Procurement", href: "/e-procurement-response" },
            { label: requestId },
          ]}
        />

        {error ? <ErrorNotice className="mt-4" message={error} onRetry={retry} /> : null}

        {loading && !row ? (
          <div className="mt-4 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-6 text-sm font-semibold text-slate-500 shadow-sm">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Memuat request...
          </div>
        ) : !row ? (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
            <EmptyState
              icon={SearchX}
              title="Request tidak ditemukan"
              description={`Tidak ada request dengan ID ${requestId}. Mungkin sudah dihapus atau tautannya salah.`}
              action={
                <Button asChild size="sm" variant="outline">
                  <Link href="/e-procurement-response">Kembali</Link>
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <ContentCard className="mt-4">
              <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-extrabold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                      {row.requestId}
                    </h1>
                    <StatusBadge tone={statusTone(status)}>{status}</StatusBadge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canResume ? (
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => void submit("Drafting")}
                      disabled={busy === "Drafting"}
                      className="font-semibold"
                    >
                      {busy === "Drafting" ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      ) : (
                        <PlayCircle className="h-4 w-4" aria-hidden />
                      )}
                      Lanjutkan drafting
                    </Button>
                  ) : null}
                  {canHold ? (
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => setConfirming("Hold")}
                      disabled={!!busy}
                      className="bg-yellow-500 font-semibold text-white hover:bg-yellow-600"
                    >
                      <PauseCircle className="h-4 w-4" aria-hidden />
                      Hold
                    </Button>
                  ) : null}
                  {canCancel ? (
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => setConfirming("Cancel")}
                      disabled={!!busy}
                      className="bg-red-600 font-semibold text-white hover:bg-red-700"
                    >
                      <XCircle className="h-4 w-4" aria-hidden />
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Ringkasan request. Garis 1px dibuat dari gap + latar, bukan border
                  per kotak, supaya tidak ada kartu di dalam kartu. */}
              <dl className="grid grid-cols-2 gap-px border-t border-slate-200 bg-slate-200 sm:grid-cols-4">
                <div className="bg-indigo-50/70 px-4 py-3.5">
                  <dt className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                    Terbuka
                  </dt>
                  <dd className="mt-0.5 text-2xl font-extrabold tracking-tight text-indigo-700">
                    <ElapsedHours start={startedAt} nowMs={nowMs} />
                  </dd>
                  <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                    {startedAt ? `Sejak ${fmtDateTime(startedAt)}` : "Belum pernah dibuka"}
                  </p>
                </div>
                <Fact label="Tanggal masuk" value={fmtDateTime(row.tanggalSubmit)} />
                <Fact label="Deadline usulan" value={fmtDate(row.deadlineUsulan)} />
                <Fact
                  label="Dikerjakan oleh"
                  value={
                    row.takenByAdminName
                      ? `${row.takenByAdminName}${row.takenAt ? `, sejak ${fmtDateTime(row.takenAt)}` : ""}`
                      : "Belum diambil"
                  }
                />
                <Fact label="Requestor" value={row.requestor || "-"} />
                <Fact label="Pemohon" value={row.pemohon || "-"} />
                <Fact label="Segmen" value={formatSegmen(row.segmen)} />
                <Fact label="Lokasi" value={row.lokasi || "-"} />
              </dl>
            </ContentCard>

            {row.backupActions?.length ? (
              <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <h2 className="text-sm font-extrabold tracking-tight text-slate-900">
                  PIC backup
                </h2>
                <ul className="mt-2 divide-y divide-slate-100">
                  {row.backupActions.map((action) => (
                    <li
                      key={action.group}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div className="text-sm">
                        <p className="font-bold text-slate-800">
                          {action.group.replace(/_/g, " ")}
                        </p>
                        <p className="text-xs text-slate-500">
                          {action.holder
                            ? `Dipegang ${action.holder}`
                            : action.allowed
                              ? "Belum diambil, bisa Anda kerjakan"
                              : `Menunggu PIC utama sampai ${fmtDateTime(action.availableAt ?? undefined)}`}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!action.allowed || claiming !== null}
                        onClick={() => void claimAsBackup(action)}
                        className="font-semibold"
                      >
                        {claiming === action.group ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                        ) : null}
                        {action.type === "takeover" ? "Ambil alih" : "Ambil"}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {row.catatan?.trim() ? (
              <ContentCard className="mt-4 p-5 sm:p-6">
                <h2 className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  Catatan
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-slate-700">
                  {row.catatan.trim()}
                </p>
              </ContentCard>
            ) : null}

            <ContentCard className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:px-6">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-extrabold tracking-tight text-slate-900">
                    Pengerjaan barang
                  </h2>
                  <Badge
                    variant="outline"
                    className="rounded-full border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-600 tabular-nums"
                  >
                    {items.length} barang
                  </Badge>
                </div>

                {canEditItems || editing ? (
                  <div className="flex items-center gap-2">
                    {editing ? (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="lg"
                          onClick={cancelEdit}
                          disabled={saving}
                          className="font-semibold text-slate-600"
                        >
                          Batal
                        </Button>
                        <Button
                          type="button"
                          size="lg"
                          onClick={() => void saveItems()}
                          disabled={saving}
                          className="font-semibold"
                        >
                          {saving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                          ) : null}
                          Simpan
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        size="lg"
                        onClick={() => void startEdit()}
                        className="bg-blue-600 font-semibold text-white hover:bg-blue-700"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                        Ubah
                      </Button>
                    )}
                  </div>
                ) : null}
              </div>

              {items.length === 0 ? (
                <EmptyState
                  icon={Package}
                  title="Tidak ada rincian barang"
                  description="Request ini dikirim tanpa item barang."
                  className="py-10"
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {(editing ? draftItems : items).map((it, idx) => (
                    <li key={it.id ?? idx} className="px-5 py-4">
                      {/* Barang kategori yang belum diambil tidak bisa diubah. */}
                      <fieldset
                        disabled={
                          editing &&
                          !!row.editableGroups &&
                          !row.editableGroups.includes(it.kategori ?? "")
                        }
                        className="min-w-0 disabled:opacity-60"
                      >
                      <dl>
                        <div>
                          <dt className="text-[11px] text-slate-500">Nama Merek</dt>
                          <dd
                            className="mt-0.5 truncate text-sm font-bold text-slate-800"
                            title={it.merek || undefined}
                          >
                            {it.merek || "-"}
                          </dd>
                        </div>
                      </dl>

                      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-[11px] sm:grid-cols-4 lg:grid-cols-5">
                        <div>
                          <dt className="text-slate-500">Kategori</dt>
                          <dd
                            className="mt-0.5 truncate font-semibold text-slate-700"
                            title={it.kategori?.replace(/_/g, " ") || undefined}
                          >
                            {it.kategori?.replace(/_/g, " ") || "-"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Sub kategori</dt>
                          <dd
                            className="mt-0.5 truncate font-semibold text-slate-700"
                            title={it.subKategori || undefined}
                          >
                            {it.subKategori || "-"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Spesifikasi</dt>
                          <dd className="mt-0.5 leading-relaxed text-slate-700">
                            {it.spesifikasi || "-"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Foto Produk</dt>
                          <dd className="mt-0.5">
                            <ProductPhotoThumb
                              full={row.brandPhotos?.[normalizeBrandKey(it.merek ?? "")]}
                              thumb={row.brandThumbs?.[normalizeBrandKey(it.merek ?? "")]}
                              alt={`foto produk ${it.merek ?? idx + 1}`}
                            />
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Pagu Per Item</dt>
                          <dd className="mt-0.5">
                            {editing ? (
                              <Input
                                type="text"
                                inputMode="numeric"
                                value={formatRibuan(it.paguPerItem)}
                                onChange={(e) => {
                                  const digits = e.target.value.replace(/\D/g, "");
                                  patchItem(idx, {
                                    paguPerItem: digits === "" ? "" : Number(digits),
                                  });
                                }}
                                aria-label={`Pagu per item ${it.merek ?? idx + 1}`}
                                className="h-8 border-slate-200 text-xs tabular-nums"
                              />
                            ) : (
                              <span className="font-semibold text-slate-700 tabular-nums">
                                {formatRupiah(it.paguPerItem)}
                              </span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Harga tayang</dt>
                          <dd className="mt-0.5">
                            {editing ? (
                              <Input
                                type="text"
                                inputMode="numeric"
                                value={formatRibuan(it.hargaTayang)}
                                onChange={(e) => {
                                  const digits = e.target.value.replace(/\D/g, "");
                                  patchItem(idx, {
                                    hargaTayang: digits === "" ? "" : Number(digits),
                                  });
                                }}
                                aria-label={`Harga tayang ${it.merek ?? idx + 1}`}
                                className="h-8 border-slate-200 text-xs tabular-nums"
                              />
                            ) : (
                              <span className="font-semibold text-slate-700 tabular-nums">
                                {formatRupiah(it.hargaTayang)}
                              </span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Status barang</dt>
                          <dd className="mt-0.5">
                            {editing ? (
                              <Select
                                value={it.statusBarangAdmin || "none"}
                                onValueChange={(v) =>
                                  patchItem(idx, {
                                    statusBarangAdmin: v === "none" ? "" : v,
                                  })
                                }
                              >
                                <SelectTrigger
                                  size="sm"
                                  aria-label={`Status barang ${it.merek ?? idx + 1}`}
                                  className="w-full border-slate-200 bg-white text-xs font-semibold text-slate-700"
                                >
                                  <SelectValue placeholder="Masuk" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">Masuk</SelectItem>
                                  {itemStatuses.map((status) => (
                                    <SelectItem key={status} value={status}>
                                      {status}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <StatusBadge tone={itemStatusTone(it.statusBarangAdmin)}>
                                {it.statusBarangAdmin || "Masuk"}
                              </StatusBadge>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Penyedia</dt>
                          <dd className="mt-0.5">
                            {editing ? (
                              <Select
                                value={it.perusahaanAdminItem || "none"}
                                onValueChange={(v) => {
                                  const value = v === "none" ? "" : v;
                                  patchItem(idx, {
                                    perusahaanAdminItem: value,
                                    vendorAdminItem: "",
                                  });
                                  if (value) void loadSupplierVendors(value);
                                }}
                              >
                                <SelectTrigger
                                  size="sm"
                                  aria-label={`Penyedia ${it.merek ?? idx + 1}`}
                                  className="w-full border-slate-200 bg-white text-xs font-semibold text-slate-700"
                                >
                                  <SelectValue placeholder="Pilih penyedia" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">Belum dipilih</SelectItem>
                                  {vendors.map((vendor) => (
                                    <SelectItem key={vendor} value={vendor}>
                                      {vendor}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <span
                                className="block truncate font-semibold text-slate-700"
                                title={it.perusahaanAdminItem || undefined}
                              >
                                {it.perusahaanAdminItem || "-"}
                              </span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Vendor</dt>
                          <dd className="mt-0.5">
                            {editing ? (
                              <Select
                                value={it.vendorAdminItem || "none"}
                                onValueChange={(v) =>
                                  patchItem(idx, {
                                    vendorAdminItem: v === "none" ? "" : v,
                                  })
                                }
                                disabled={!it.perusahaanAdminItem}
                              >
                                <SelectTrigger
                                  size="sm"
                                  aria-label={`Vendor ${it.merek ?? idx + 1}`}
                                  disabled={!it.perusahaanAdminItem}
                                  className="w-full border-slate-200 bg-white text-xs font-semibold text-slate-700 disabled:opacity-60"
                                >
                                  <SelectValue
                                    placeholder={
                                      it.perusahaanAdminItem
                                        ? "Pilih vendor"
                                        : "Pilih penyedia dulu"
                                    }
                                  />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">Belum dipilih</SelectItem>
                                  {(supplierVendors[it.perusahaanAdminItem ?? ""] ?? []).map(
                                    (vendor) => (
                                      <SelectItem key={vendor} value={vendor}>
                                        {vendor}
                                      </SelectItem>
                                    ),
                                  )}
                                </SelectContent>
                              </Select>
                            ) : (
                              <span
                                className="block truncate font-semibold text-slate-700"
                                title={it.vendorAdminItem || undefined}
                              >
                                {it.vendorAdminItem || "-"}
                              </span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Link Inaproc</dt>
                          <dd className="mt-0.5">
                            {editing ? (
                              <Input
                                type="url"
                                value={it.linkInaproc ?? ""}
                                onChange={(e) =>
                                  patchItem(idx, { linkInaproc: e.target.value })
                                }
                                placeholder="https://..."
                                aria-label={`Link Inaproc ${it.merek ?? idx + 1}`}
                                className="h-8 border-slate-200 text-xs"
                              />
                            ) : it.linkInaproc ? (
                              <ItemLink href={it.linkInaproc} label="Buka" />
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Link E-Commerce</dt>
                          <dd className="mt-0.5">
                            {editing ? (
                              <Input
                                type="url"
                                value={it.linkEcom ?? ""}
                                onChange={(e) =>
                                  patchItem(idx, { linkEcom: e.target.value })
                                }
                                placeholder="https://..."
                                aria-label={`Link E-Commerce ${it.merek ?? idx + 1}`}
                                className="h-8 border-slate-200 text-xs"
                              />
                            ) : it.linkEcom ? (
                              <ItemLink href={it.linkEcom} label="Buka" />
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Tayang Inaproc</dt>
                          <dd className="mt-0.5">
                            {editing ? (
                              <Select
                                value={it.tayangInaprocAdmin || "none"}
                                onValueChange={(v) =>
                                  patchItem(idx, {
                                    tayangInaprocAdmin: v === "none" ? "" : v,
                                  })
                                }
                              >
                                <SelectTrigger
                                  size="sm"
                                  aria-label={`Tayang Inaproc ${it.merek ?? idx + 1}`}
                                  className="w-full border-slate-200 bg-white text-xs font-semibold text-slate-700"
                                >
                                  <SelectValue placeholder="Pilih" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="none">Belum dipilih</SelectItem>
                                  <SelectItem value="Ya">Ya</SelectItem>
                                  <SelectItem value="Tidak">Tidak</SelectItem>
                                </SelectContent>
                              </Select>
                            ) : (
                              <span className="font-semibold text-slate-700">
                                {it.tayangInaprocAdmin || "-"}
                              </span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Kuantitas Pengajuan</dt>
                          <dd className="mt-0.5 font-semibold text-slate-700 tabular-nums">
                            {it.qty ?? "-"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Realisasi Pengajuan</dt>
                          <dd className="mt-0.5">
                            {editing ? (
                              <Input
                                type="number"
                                min={0}
                                step={1}
                                inputMode="numeric"
                                value={it.realisasiPengajuan ?? ""}
                                onChange={(e) =>
                                  patchItem(idx, {
                                    realisasiPengajuan:
                                      e.target.value === ""
                                        ? ""
                                        : Math.max(0, Number(e.target.value)),
                                  })
                                }
                                aria-label={`Realisasi pengajuan ${it.merek ?? idx + 1}`}
                                className="h-8 border-slate-200 text-xs"
                              />
                            ) : (
                              <span className="font-semibold text-slate-700 tabular-nums">
                                {it.realisasiPengajuan === "" ||
                                it.realisasiPengajuan === undefined ||
                                it.realisasiPengajuan === null
                                  ? "-"
                                  : Number(it.realisasiPengajuan).toLocaleString("id-ID")}
                              </span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Total Harga Request</dt>
                          <dd className="mt-0.5 font-semibold text-slate-700 tabular-nums">
                            {totalHarga(it.paguPerItem, it.qty)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Total Harga Aktual</dt>
                          <dd className="mt-0.5 font-semibold text-slate-700 tabular-nums">
                            {totalHarga(it.realisasiPengajuan, it.hargaTayang)}
                          </dd>
                        </div>
                        <div className="col-span-2 sm:col-span-4 lg:col-span-5">
                          <dt className="text-slate-500">Catatan barang</dt>
                          <dd className="mt-0.5">
                            {editing ? (
                              <Textarea
                                value={it.catatanAdminItem ?? ""}
                                onChange={(e) =>
                                  patchItem(idx, { catatanAdminItem: e.target.value })
                                }
                                placeholder="Catatan..."
                                aria-label={`Catatan ${it.merek ?? idx + 1}`}
                                className="min-h-16 border-slate-200 bg-white text-xs"
                              />
                            ) : (
                              <div className="min-h-16 rounded-md border border-slate-200 bg-slate-50/60 px-2.5 py-2 leading-relaxed whitespace-pre-wrap text-slate-700">
                                {it.catatanAdminItem || "-"}
                              </div>
                            )}
                          </dd>
                        </div>
                      </dl>

                      </fieldset>
                    </li>
                  ))}
                </ul>
              )}
            </ContentCard>

            {/* Card Approval disembunyikan sementara. */}
            {false && (
            <section className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:px-6">
                <div>
                  <h2 className="text-sm font-extrabold tracking-tight text-slate-900">
                    Approval
                  </h2>
                </div>
                {approvalDirty ? (
                  <Button
                    type="button"
                    size="lg"
                    onClick={() => void saveApproval()}
                    disabled={savingApproval}
                    className="font-semibold"
                  >
                    {savingApproval ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : null}
                    Simpan
                  </Button>
                ) : null}
              </div>

              <dl className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
                <div>
                  <dt className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                    Status usulan (otomatis)
                  </dt>
                  <dd className="mt-1">
                    <StatusBadge tone={statusTone(status)}>{status}</StatusBadge>
                  </dd>
                  <p className="mt-1 text-[11px] font-medium text-slate-500">
                    Dihitung dari status barang.
                  </p>
                </div>

                <div>
                  <dt className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                    Status akhir
                  </dt>
                  <dd className="mt-1">
                    {allItemsDone ? (
                      <Select
                        value={approvalValue || "none"}
                        onValueChange={(v) =>
                          setApprovalDraft(v === "none" ? "" : v)
                        }
                      >
                        <SelectTrigger
                          aria-label="Status akhir"
                          size="sm"
                          className="w-full rounded-md border-slate-200 bg-white text-xs font-semibold text-slate-700"
                        >
                          <SelectValue placeholder="Pilih status akhir" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Belum dipilih</SelectItem>
                          {akhirOptions.map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <p className="text-xs font-medium text-slate-500">
                        Terkunci. Semua barang harus Done dulu.
                      </p>
                    )}
                  </dd>
                </div>
              </dl>
            </section>
            )}
          </>
        )}
      </div>

      <AlertDialog
        open={!!confirming}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirming(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirming ? CONFIRM[confirming].title : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirming ? CONFIRM[confirming].message : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!busy} className="text-xs font-bold">
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant={confirming === "Cancel" ? "destructive" : "primary"}
              disabled={!!busy}
              onClick={() => {
                if (confirming) void submit(confirming);
              }}
              className="text-xs font-bold"
            >
              {busy === confirming ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : null}
              {confirming ? CONFIRM[confirming].confirmText : "OK"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {toast ? <Toast message={toast} onDone={() => setToast("")} /> : null}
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

/** Warna badge status barang; nilainya bebas dari parameter status_keputusan. */
function itemStatusTone(value?: string): string {
  switch ((value || "").toLowerCase()) {
    case "done":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "progress":
      return "border-indigo-200 bg-indigo-50 text-indigo-700";
    case "hold":
      return "border-slate-300 bg-slate-100 text-slate-700";
    case "cancel":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-slate-200 bg-white text-slate-600";
  }
}

function ItemLink({ href, label }: { href: string; label: string }) {
  // Tautan berasal dari input pengguna; hanya http(s) yang boleh dirender
  // sebagai anchor agar "javascript:" tidak bisa dieksekusi.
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
      {label}
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}
