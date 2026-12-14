"use client";

import { use, useEffect, useState } from "react";
import { Loader2, Lock, Plus, Trophy } from "lucide-react";

import { ContentCard } from "@/components/metronic/content-card";
import { Drawer, DrawerFormRow } from "@/components/metronic/drawer";
import { PageHeader } from "@/components/metronic/page-header";
import { useSession } from "@/components/session/SessionProvider";
import { Toast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Input } from "@/components/ui/input";
import MultiSelectFilter from "@/components/ui/MultiSelectFilter";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { fmtDateTime } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { NEGOTIATION_LABELS, NEGOTIATION_STATUSES, NEGOTIATION_TONES } from "@/lib/procurement";
import { cn } from "@/lib/utils";

import { api, canOpen, percent, send, type ProcurementDetail } from "../shared";

type Item = ProcurementDetail["items"][number];

type DrawerState =
  | { kind: "item" }
  | { kind: "offer"; item: Item; supplierId?: string }
  | { kind: "price"; item: Item }
  | { kind: "request"; item: Item };

type Field = { name: string; label: string; type?: "number" | "textarea"; required?: boolean };

const FORMS: Record<DrawerState["kind"], { title: string; action: string; fields: Field[] }> = {
  item: {
    title: "Tambah Barang",
    action: "addItem",
    fields: [
      { name: "nama", label: "Nama barang", required: true },
      { name: "spesifikasi", label: "Spesifikasi", type: "textarea" },
      { name: "qty", label: "Jumlah", type: "number", required: true },
      { name: "satuan", label: "Satuan" },
      { name: "hargaJual", label: "Harga jual per satuan", type: "number" },
    ],
  },
  offer: {
    title: "Penawaran Supplier",
    action: "setOffer",
    fields: [
      { name: "hargaBeli", label: "Harga beli per satuan", type: "number", required: true },
      { name: "catatan", label: "Catatan", type: "textarea" },
    ],
  },
  price: {
    title: "Ubah Harga Jual",
    action: "setHargaJual",
    fields: [
      { name: "hargaJual", label: "Harga jual per satuan", type: "number", required: true },
      { name: "note", label: "Alasan perubahan", type: "textarea" },
    ],
  },
  request: {
    title: "Request Penyesuaian Harga",
    action: "addRequest",
    fields: [
      { name: "hargaDiminta", label: "Harga jual yang diminta", type: "number", required: true },
      { name: "alasan", label: "Alasan", type: "textarea", required: true },
    ],
  },
};

function initialValues(state: DrawerState): Record<string, string> {
  if (state.kind === "price") return { hargaJual: String(state.item.hargaJual ?? "") };
  if (state.kind === "offer") {
    const offer = state.item.offers.find((o) => o.supplierId === state.supplierId);
    return {
      supplierId: offer?.supplierId ?? "",
      hargaBeli: String(offer?.hargaBeli ?? ""),
      catatan: offer?.catatan ?? "",
    };
  }
  return {};
}

function ActionDrawer({
  state,
  saving,
  error,
  onClose,
  onSubmit,
}: {
  state: DrawerState;
  saving: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const form = FORMS[state.kind];
  const [values, setValues] = useState(() => initialValues(state));
  const [suppliers, setSuppliers] = useState<{ value: string; label: string }[]>([]);
  const [supplierError, setSupplierError] = useState("");
  const needsSupplier = state.kind === "offer" && !state.supplierId;

  useEffect(() => {
    if (!needsSupplier) return;
    // Daftar dibatasi 100 per halaman oleh API, jadi semua halaman diambil.
    (async () => {
      const options: { value: string; label: string }[] = [];
      for (let page = 1, last = 1; page <= last; page++) {
        const json = await api<{
          data: { _id: string; name: string; perusahaan: string }[];
          pagination: { totalPages: number };
        }>(`/api/supplier?pageSize=100&sort=name&dir=asc&page=${page}`);
        options.push(...json.data.map((s) => ({ value: s._id, label: `${s.name} · ${s.perusahaan}` })));
        last = json.pagination.totalPages;
      }
      setSuppliers(options);
    })().catch((e: Error) => setSupplierError(e.message));
  }, [needsSupplier]);

  const incomplete =
    form.fields.some((f) => f.required && !values[f.name]?.trim()) || (state.kind === "offer" && !values.supplierId);

  return (
    <Drawer
      title={form.title}
      description={"item" in state ? state.item.nama : undefined}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            type="button"
            disabled={saving || incomplete}
            onClick={() =>
              onSubmit({ ...values, action: form.action, itemId: "item" in state ? state.item.itemId : undefined })
            }
          >
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Simpan
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error || supplierError ? <ErrorNotice message={error || supplierError} /> : null}
        {needsSupplier ? (
          <DrawerFormRow label="Supplier" htmlFor="supplierId" required>
            <MultiSelectFilter
              single
              id="supplierId"
              label="Supplier"
              placeholder="Pilih supplier"
              options={suppliers}
              value={values.supplierId ? [values.supplierId] : []}
              onChange={([supplierId]) => setValues((v) => ({ ...v, supplierId: supplierId ?? "" }))}
            />
          </DrawerFormRow>
        ) : null}
        {form.fields.map((f) => (
          <DrawerFormRow key={f.name} label={f.label} htmlFor={f.name} required={f.required}>
            {f.type === "textarea" ? (
              <Textarea
                id={f.name}
                value={values[f.name] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
              />
            ) : (
              <Input
                id={f.name}
                type={f.type ?? "text"}
                min={f.type === "number" ? 0 : undefined}
                value={values[f.name] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
              />
            )}
          </DrawerFormRow>
        ))}
      </div>
    </Drawer>
  );
}

export default function ProcurementDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, loading: sessionLoading } = useSession();
  const allowed = !!user && canOpen(user.role);

  const [doc, setDoc] = useState<ProcurementDetail | null>(null);
  const [error, setError] = useState("");
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const [drawerError, setDrawerError] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [biayaLain, setBiayaLain] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!allowed) return;
    api<{ data: ProcurementDetail }>(`/api/mpms/${id}`)
      .then((json) => {
        setDoc(json.data);
        setBiayaLain(String(json.data.biayaLain));
        setError("");
      })
      .catch((e: Error) => setError(e.message));
  }, [allowed, id, reloadKey]);

  async function act(body: Record<string, unknown>) {
    setSaving(true);
    setError("");
    setDrawerError("");
    try {
      const json = await api<{ data: ProcurementDetail }>(`/api/mpms/${id}`, send("PATCH", body));
      setDoc(json.data);
      setBiayaLain(String(json.data.biayaLain));
      setDrawer(null);
      setToast("Perubahan tersimpan");
    } catch (e) {
      (drawer ? setDrawerError : setError)((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const open = (state: DrawerState) => {
    setDrawerError("");
    setDrawer(state);
  };

  if (sessionLoading) {
    return <Loader2 className="mx-auto mt-24 size-6 animate-spin text-slate-400" aria-label="Memuat" />;
  }
  if (!allowed) {
    return <EmptyState icon={Lock} title="Tidak berwenang" description="Halaman ini khusus Admin Procurement." />;
  }

  // Kolom perbandingan: semua supplier yang pernah menawar di pengadaan ini.
  const vendors = [
    ...new Map(doc?.items.flatMap((i) => i.offers.map((o) => [o.supplierId, o.supplierName] as const))).entries(),
  ];
  const locked = doc?.status === "DEAL" || doc?.status === "BATAL";
  const disabled = saving || locked;

  const stats = doc
    ? [
        { label: "Harga beli", value: formatRupiah(doc.costing.totalBeli) },
        { label: "Biaya lain", value: formatRupiah(doc.costing.biayaLain) },
        { label: "Harga jual", value: formatRupiah(doc.costing.totalJual) },
        { label: "Margin", value: formatRupiah(doc.costing.margin) },
        { label: "Margin %", value: percent(doc.costing.marginPct) },
        { label: "Item belum lengkap", value: doc.costing.belumLengkap },
      ]
    : [];

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6">
        <PageHeader
          backHref="/mpms"
          title={doc ? doc.judul : "Pengadaan"}
          description={doc ? [doc.code, doc.instansi, doc.sphNumber].filter(Boolean).join(" · ") : undefined}
          actions={
            doc ? (
              <>
                <Select value={doc.status} disabled={saving} onValueChange={(status) => act({ action: "setStatus", status })}>
                  <SelectTrigger aria-label="Status negosiasi" className="w-44 bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NEGOTIATION_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {NEGOTIATION_LABELS[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button type="button" disabled={disabled} onClick={() => open({ kind: "item" })}>
                  <Plus className="size-4" aria-hidden />
                  Tambah Barang
                </Button>
              </>
            ) : null
          }
        />

        {error ? <ErrorNotice message={error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}
        {!doc && !error ? <Loader2 className="mx-auto size-6 animate-spin text-slate-400" aria-label="Memuat" /> : null}

        {doc ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <StatusBadge tone={NEGOTIATION_TONES[doc.status]}>{NEGOTIATION_LABELS[doc.status]}</StatusBadge>
              <span>Diperbarui {fmtDateTime(doc.updatedAt)} oleh {doc.updated_by}</span>
              {locked ? <span>Harga terkunci; ubah status ke Negosiasi untuk mengedit.</span> : null}
            </div>

            <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              {stats.map((s) => (
                <ContentCard key={s.label} className="p-4">
                  <dt className="text-xs text-slate-500">{s.label}</dt>
                  <dd className="mt-1 text-lg font-semibold break-words text-slate-900 tabular-nums">{s.value}</dd>
                </ContentCard>
              ))}
            </dl>

            <div className="flex flex-wrap items-end gap-2">
              <DrawerFormRow label="Biaya lain (kirim, instalasi, operasional)" htmlFor="biayaLain">
                <Input
                  id="biayaLain"
                  type="number"
                  min={0}
                  disabled={disabled}
                  value={biayaLain}
                  onChange={(e) => setBiayaLain(e.target.value)}
                  className="w-64 bg-white"
                />
              </DrawerFormRow>
              <Button
                type="button"
                variant="outline"
                disabled={disabled || biayaLain === String(doc.biayaLain)}
                onClick={() => act({ action: "setBiayaLain", biayaLain })}
              >
                Simpan biaya
              </Button>
            </div>

            <ContentCard>
              {doc.items.length === 0 ? (
                <EmptyState title="Belum ada barang" description="Tambahkan barang yang akan diadakan." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-left">
                        <th scope="col" className="min-w-64 px-3 py-2">Barang</th>
                        <th scope="col" className="min-w-40 border-l border-slate-200 px-3 py-2 text-right">Harga jual</th>
                        {vendors.map(([supplierId, name]) => (
                          <th key={supplierId} scope="col" className="min-w-40 border-l border-slate-200 px-3 py-2 text-right">
                            {name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {doc.items.map((item) => {
                        const cheapest = Math.min(...item.offers.map((o) => o.hargaBeli));
                        const pending = doc.requests.find((r) => r.itemId === item.itemId && r.status === "PENDING");
                        return (
                          <tr key={item.itemId} className="border-b border-slate-100 align-top">
                            <th scope="row" className="px-3 py-3 text-left font-normal">
                              <p className={cn("font-semibold text-slate-900", !item.tayang && "text-slate-400 line-through")}>
                                {item.nama}
                              </p>
                              <p className="whitespace-pre-line text-slate-500">{item.spesifikasi}</p>
                              <p className="text-slate-500">
                                {item.qty.toLocaleString("id-ID")} {item.satuan}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => open({ kind: "offer", item })}>
                                  Tambah penawaran
                                </Button>
                                <Button type="button" variant="outline" size="sm" disabled={disabled || !!pending} onClick={() => open({ kind: "request", item })}>
                                  Request harga
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={disabled}
                                  onClick={() => act({ action: "setTayang", itemId: item.itemId, tayang: !item.tayang })}
                                >
                                  {item.tayang ? "Take down" : "Tayangkan lagi"}
                                </Button>
                              </div>
                            </th>
                            <td className="border-l border-slate-200 px-3 py-3 text-right tabular-nums">
                              <p className="font-semibold">{formatRupiah(item.hargaJual)}</p>
                              <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => open({ kind: "price", item })}>
                                Ubah harga
                              </Button>
                              {pending ? (
                                <div className="mt-2 rounded-md bg-amber-50 p-2 text-left">
                                  <p className="font-semibold text-amber-800">Diminta {formatRupiah(pending.hargaDiminta)}</p>
                                  <p className="text-amber-800">{pending.alasan}</p>
                                  <div className="mt-1.5 flex gap-1.5">
                                    <Button type="button" size="sm" disabled={disabled} onClick={() => act({ action: "decideRequest", requestId: pending.requestId, approve: true })}>
                                      Setujui
                                    </Button>
                                    <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => act({ action: "decideRequest", requestId: pending.requestId, approve: false })}>
                                      Tolak
                                    </Button>
                                  </div>
                                </div>
                              ) : null}
                            </td>
                            {vendors.map(([supplierId, name]) => {
                              const offer = item.offers.find((o) => o.supplierId === supplierId);
                              const won = !!offer && item.awardedSupplierId === supplierId;
                              return (
                                <td
                                  key={supplierId}
                                  className={cn(
                                    "border-l border-slate-200 px-3 py-3 text-right tabular-nums",
                                    offer?.hargaBeli === cheapest && "bg-emerald-50",
                                    won && "bg-violet-100",
                                  )}
                                >
                                  {offer ? (
                                    <>
                                      <p className="font-semibold">{formatRupiah(offer.hargaBeli * item.qty)}</p>
                                      <p className="text-slate-500">
                                        {item.qty.toLocaleString("id-ID")} × {formatRupiah(offer.hargaBeli)}
                                      </p>
                                      {offer.hargaBeli === cheapest ? <p className="text-emerald-700">Termurah</p> : null}
                                      {offer.catatan ? <p className="text-slate-500">{offer.catatan}</p> : null}
                                      <div className="mt-1 flex justify-end gap-1">
                                        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => open({ kind: "offer", item, supplierId })}>
                                          Ubah
                                        </Button>
                                        <Button
                                          type="button"
                                          variant={won ? "primary" : "outline"}
                                          size="sm"
                                          disabled={disabled}
                                          aria-pressed={won}
                                          aria-label={`${won ? "Batalkan pemenang" : "Pilih"} ${name} untuk ${item.nama}`}
                                          onClick={() => act({ action: "award", itemId: item.itemId, supplierId: won ? null : supplierId })}
                                        >
                                          <Trophy className="size-4" aria-hidden />
                                          {won ? "Terpilih" : "Pilih"}
                                        </Button>
                                      </div>
                                    </>
                                  ) : (
                                    <span className="text-slate-400">-</span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </ContentCard>
          </>
        ) : null}
      </div>

      {drawer ? (
        <ActionDrawer
          state={drawer}
          saving={saving}
          error={drawerError}
          onClose={() => setDrawer(null)}
          onSubmit={act}
        />
      ) : null}
      {toast ? <Toast message={toast} onDone={() => setToast("")} /> : null}
    </div>
  );
}
