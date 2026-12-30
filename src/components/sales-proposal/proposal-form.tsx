"use client";

import { useCallback, useEffect, useState } from "react";
import { FileText, Loader2, ShoppingCart } from "lucide-react";

import { Sortable, SortableItem } from "@/components/reui/sortable";
import { ActionButton, CartDialog, FormHeader, FormRow, FormSection, FormUiProvider, StickyBar, useQmsUi } from "@/components/sales-proposal/form-ui";
import { CartItem } from "@/components/sales-proposal/cart-item";
import { CatalogPicker, ManualProductForm, type CatalogProduct } from "@/components/sales-proposal/product-picker";
import { ProposalPreview, emailProposalPdf } from "@/components/sales-proposal/proposal-preview";
import { SelectField } from "@/components/sales-proposal/select-field";
import { TermsPicker } from "@/components/sales-proposal/terms-picker";
import { useSession } from "@/components/session/SessionProvider";
import { Toast } from "@/components/Toast";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Input } from "@/components/ui/input";
import MultiSelectFilter from "@/components/ui/MultiSelectFilter";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { formatRupiah } from "@/lib/format-rupiah";
import { isPlaceholderPhoto, catalogPhotoKeyOf } from "@/lib/katalog-photos";
import { QUOTATION_COMPANIES } from "@/lib/quotation";
import { CATALOG_MAIN_LABEL, ROLE_LABELS, SPECIALIST_CATEGORIES, isRole } from "@/lib/roles";
import {
  PRICE_MODES,
  PROPOSAL_ROLES,
  PROPOSAL_SEGMENTS,
  PROPOSAL_UOMS,
  belowPartnerPrice,
  catalogLink,
  catalogPrice,
  defaultTerms,
  emptyItem,
  modeForSegment,
  parsePriceMode,
  parseProposalInput,
  proposalFieldErrors,
  proposalTotal,
  toCatalogInfo,
  type CatalogInfo,
  type PriceMode,
  type ProposalInput,
  type ProposalItem,
  type SalesProposal,
} from "@/lib/sales-proposal";
import { CatalogCardPicker, type PickerProduct } from "@/components/e-procurement/catalog-card-picker";
import type { SubCategoryMapping } from "@/lib/eproc-product-fields";
import { activeSalesSegment, parseSalesSegments, priceLabelForSalesSegment, priceModeForSalesSegment } from "@/lib/sales-segment";
import type { LocationOption } from "@/lib/location";

type Draft = Omit<ProposalInput, "perusahaan"> & { perusahaan: ProposalInput["perusahaan"] | "" };

type InitData = {
  requests: { requestId: string; pemohon: string; noSurat: string }[];
  manualProducts: ProposalItem[];
  sales: { userId: string; fullName: string; salesCode: string; role: string; roleSegmen: string[] }[];
};

type Detail = {
  request: { requestId: string; pemohon: string; lokasi: string; catatan: string; segmen: string; perusahaan: Draft["perusahaan"]; salesUserId: string };
  proposal: SalesProposal | null;
  prefill: ProposalItem[];
  prices: Record<string, CatalogInfo>;
};

const SORTS = [
  {
    value: "name_asc",
    label: "Abjad (A-Z)",
    compare: (a: ProposalItem, b: ProposalItem) => a.nama.localeCompare(b.nama, "id"),
  },
  {
    value: "price_asc",
    label: "Harga Item Termurah",
    compare: (a: ProposalItem, b: ProposalItem) => a.harga - b.harga,
  },
  {
    value: "price_desc",
    label: "Harga Item Termahal",
    compare: (a: ProposalItem, b: ProposalItem) => b.harga - a.harga,
  },
  {
    value: "subtotal_asc",
    label: "Subtotal Terendah",
    compare: (a: ProposalItem, b: ProposalItem) => a.harga * a.qty - b.harga * b.qty,
  },
  {
    value: "subtotal_desc",
    label: "Subtotal Tertinggi",
    compare: (a: ProposalItem, b: ProposalItem) => b.harga * b.qty - a.harga * a.qty,
  },
];

const AUTO_SALES = "auto";
const MAIN_PRODUCT = CATALOG_MAIN_LABEL;
const YES_NO = [
  { value: "ya", label: "Ya" },
  { value: "tidak", label: "Tidak" },
];
const IMAGE_PLACEMENTS = [
  { value: "lampiran", label: "Opsi 1 (Halaman Lampiran)" },
  { value: "inline", label: "Opsi 2 (Disisipkan di Tabel)" },
];
const GRID_COLUMNS = [1, 2, 3].map((n) => ({ value: String(n), label: `${n} Kolom` }));

// Hanya dipanggil dari event handler.
const newId = () => `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function today(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

function newDraft(): Draft {
  return {
    salesUserId: "",
    noSuratManual: "",
    tanggalSurat: today(),
    perusahaan: "",
    segmen: "",
    pemohon: "",
    lokasi: "",
    modeHarga: "srp",
    showTkdn: true,
    showLink: true,
    showHargaTayang: true,
    showTotal: true,
    lokasiGambar: "lampiran",
    kolomLampiran: 1,
    terms: defaultTerms(),
    items: [],
  };
}

function draftFrom(proposal: SalesProposal): Draft {
  const { noSurat: _n, sales, revisi: _r, createdBy: _b, createdAt: _c, updatedAt: _u, ...fields } = proposal;
  return { ...fields, salesUserId: sales.userId, noSuratManual: "" };
}

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? fallback);
  return json.data;
}

function YesNoField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <FormRow label={label} htmlFor={id}>
      <SelectField id={id} value={value ? "ya" : "tidak"} onChange={(v) => onChange(v === "ya")} options={YES_NO} />
    </FormRow>
  );
}

function FormSkeleton() {
  return (
    <div role="status" aria-label="Memuat data" className="flex flex-col gap-4">
      <Skeleton className="h-10 w-72" />
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-40 w-full" />
      ))}
    </div>
  );
}

/** editId diisi pada halaman Ubah; kosong berarti Tambah. */
function ProposalForm({ editId = "", listHref: explicitList }: { editId?: string; listHref?: string }) {
  const listHref = explicitList ?? "/usulan-sales";
  const qms = useQmsUi();
  const docName = qms ? "SPH Mandiri" : "Usulan Sales";
  const { user: me } = useSession();
  const ownSalesId = me?.role === "SALES" ? me.userId : "";

  const [init, setInit] = useState<InitData | null>(null);
  /** null = gagal dimuat. */
  const [locations, setLocations] = useState<LocationOption[] | null>([]);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState<Draft>(newDraft);
  const [requestId, setRequestId] = useState("");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<SalesProposal | null>(null);
  const [catalog, setCatalog] = useState<Record<string, CatalogInfo>>({});
  const [loadingRequest, setLoadingRequest] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  // id baru tiap penolakan supaya toast muncul lagi walau pesannya sama.
  const [invalid, setInvalid] = useState<{ id: number; message: string } | null>(null);
  const clearInvalid = useCallback(() => setInvalid(null), []);
  const [toast, setToast] = useState("");

  // Nomor section QMS bergeser satu bila section Mode Harga disembunyikan (role Sales).
  const qmsNo = (n: number) => (me?.role === "SALES" ? n - 1 : n);
  const salesSegments = parseSalesSegments(
    // "Otomatis" tanpa pemilik request berarti surat atas nama pengguna yang login.
    init?.sales.find((s) => s.userId === (ownSalesId || draft.salesUserId || me?.userId))?.roleSegmen,
  );
  const salesSegment = activeSalesSegment(salesSegments, draft.segmen);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const setItems = (update: (items: ProposalItem[]) => ProposalItem[]) =>
    setDraft((d) => ({ ...d, items: update(d.items) }));

  const [mappings, setMappings] = useState<SubCategoryMapping[]>([]);
  useEffect(() => {
    if (!qms) return;
    // Tanpa pemetaan, filter Sub Kategori saja yang kosong; katalog tetap bisa dipakai.
    fetch("/api/category-mappings/options", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { data?: SubCategoryMapping[] } | null) => setMappings(json?.data ?? []))
      .catch(() => setMappings([]));
  }, [qms]);

  const loadInit = useCallback(async () => {
    try {
      const [data, places] = await Promise.all([
        fetch("/api/e-procurement/proposals", { cache: "no-store" }).then((res) =>
          readJson<InitData>(res, "Gagal memuat data"),
        ),
        // Kegagalan memuat lokasi tidak menghalangi form; dropdown-nya yang memberi tahu.
        fetch("/api/locations")
          .then((res) => readJson<LocationOption[]>(res, "Gagal memuat lokasi"))
          .catch(() => null),
      ]);
      setInit(data);
      setLocations(places);
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Gagal memuat data");
    }
  }, []);

  const pickRequest = useCallback(async (id: string) => {
    setError("");
    if (!id) {
      setRequestId("");
      setSaved(null);
      setNote("");
      setDraft(newDraft());
      return;
    }
    setShowErrors(false);
    setLoadingRequest(true);
    try {
      const res = await fetch(`/api/e-procurement/proposals/${encodeURIComponent(id)}`, { cache: "no-store" });
      const { request, proposal, prefill, prices } = await readJson<Detail>(res, "Gagal memuat request");
      setRequestId(request.requestId);
      setNote(request.catatan);
      setSaved(proposal);
      setCatalog((c) => ({ ...c, ...prices }));
      setDraft(
        proposal
          ? draftFrom(proposal)
          : {
              ...newDraft(),
              salesUserId: request.salesUserId,
              pemohon: request.pemohon,
              lokasi: request.lokasi,
              segmen: request.segmen,
              perusahaan: request.perusahaan,
              modeHarga: modeForSegment(request.segmen),
              items: prefill,
            },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat request");
    } finally {
      setLoadingRequest(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- muat data awal sekali dari API
    void loadInit();
    if (editId) void pickRequest(editId);
  }, [loadInit, pickRequest, editId]);

  const addCatalogProduct = (product: CatalogProduct) => {
    const info = toCatalogInfo(product);
    setCatalog((c) => ({ ...c, [product._id]: info }));
    setItems((items) => {
      if (items.some((i) => i.produkId === product._id)) {
        return items.map((i) => (i.produkId === product._id ? { ...i, qty: i.qty + 1 } : i));
      }
      const price = catalogPrice(info, draft.modeHarga);
      return [
        ...items,
        {
          ...emptyItem(newId()),
          produkId: product._id,
          isManual: false,
          nama: product.namaProduk,
          spesifikasi: product.spesifikasiProduk ?? "",
          tkdn: product.tkdnBmp ? `${product.tkdnBmp}%` : "",
          link: catalogLink(info, draft.perusahaan),
          uom: PROPOSAL_UOMS.find((u) => u.toLowerCase() === product.satuanProduk?.toLowerCase()) ?? "",
          harga: price,
          hargaTayang: price || "",
          // Foto di storage langsung jadi lampiran; tautan luar/lama hanya bisa jadi pratinjau.
          ...(isPlaceholderPhoto(product.fotoUtama)
            ? {}
            : catalogPhotoKeyOf(product.fotoUtama!)
              ? { lampiran: [{ url: product.fotoUtama!, caption: "" }] }
              : { foto: { url: product.fotoUtama!, caption: "" } }),
        },
      ];
    });
    setToast(`${product.namaProduk} masuk keranjang`);
  };

  const changeMode = (modeHarga: PriceMode) =>
    setDraft((d) => ({
      ...d,
      modeHarga,
      items: d.items.map((i) => {
        const info = i.produkId ? catalog[i.produkId] : undefined;
        return info ? { ...i, harga: catalogPrice(info, modeHarga) } : i;
      }),
    }));

  // Usulan baru mengikuti segmen sales; usulan tersimpan tidak dihitung ulang.
  const segmentMode = salesSegment ? priceModeForSalesSegment(salesSegment) : null;
  useEffect(() => {
    if (segmentMode && !saved && draft.modeHarga !== segmentMode) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sinkronkan mode harga dengan segmen sales
      changeMode(segmentMode);
    }
    // changeMode hanya membaca catalog terbaru lewat closure; cukup dijalankan saat mode/segmen berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmentMode, saved, draft.modeHarga]);

  const changeCompany = (perusahaan: Draft["perusahaan"]) =>
    setDraft((d) => ({
      ...d,
      perusahaan,
      items: d.items.map((i) => {
        const info = i.produkId ? catalog[i.produkId] : undefined;
        // Link yang sudah diketik sendiri tidak ditimpa.
        if (!info || ![info.linkMabel, info.linkArdit, ""].includes(i.link)) return i;
        return { ...i, link: catalogLink(info, perusahaan) };
      }),
    }));

  // Dihitung ulang tiap render: pesan hilang sendiri begitu kolomnya diisi.
  const fieldErrors = showErrors ? proposalFieldErrors(draft) : null;
  const headerErrors = fieldErrors?.header ?? {};
  const reject = (message: string) => setInvalid((previous) => ({ id: (previous?.id ?? 0) + 1, message }));

  const save = async () => {
    setShowErrors(true);
    setError("");
    const parsed = parseProposalInput(draft);
    if (!parsed.ok) {
      // Kolom header ada di belakang keranjang; tutup supaya pesan merahnya terlihat.
      const { lokasiGambar: _inCart, ...onPage } = proposalFieldErrors(draft).header;
      if (Object.keys(onPage).length) setCartOpen(false);
      return reject(parsed.error);
    }
    const priceError = belowPartnerPrice(
      parsed.value.items,
      new Map(Object.entries(catalog).map(([id, info]) => [id, info.partner])),
    );
    if (priceError) return reject(priceError);

    setSaving(true);
    setError("");
    try {
      const url = requestId
        ? `/api/e-procurement/proposals/${encodeURIComponent(requestId)}`
        : "/api/e-procurement/proposals";
      const res = await fetch(url, {
        method: requestId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.value),
      });
      const result = await readJson<{ requestId: string; proposal: SalesProposal }>(res, "Gagal menyimpan usulan");
      const mail = await emailProposalPdf(result.requestId, result.proposal);
      const message = `Usulan ${result.proposal.noSurat} tersimpan. ${mail.ok ? mail.message : `Email gagal: ${mail.message}`}`;
      if (mail.ok) setToast(message);
      else reject(message);
      setRequestId(result.requestId);
      setSaved(result.proposal);
      setDraft(draftFrom(result.proposal));
      setCartOpen(false);
      setPreview(true);
      void loadInit();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan usulan");
    } finally {
      setSaving(false);
    }
  };

  const total = proposalTotal(draft.items);
  const attachments = draft.items.reduce((sum, i) => sum + i.lampiran.length, 0);

  const catalogCards = {
    mobilePageSize: 6,
    onPick: (product: PickerProduct) => addCatalogProduct(product as CatalogProduct),
    counts: Object.fromEntries(draft.items.flatMap((i) => (i.produkId ? [[i.produkId, i.qty]] : []))),
    categories: [...new Set<string>([...SPECIALIST_CATEGORIES, ...mappings.map((m) => m.group)])],
    mappings,
    priceOf: (product: PickerProduct) => catalogPrice(toCatalogInfo(product as CatalogProduct), draft.modeHarga),
  };

  if (loadError && !init) {
    return <ErrorNotice message={loadError} onRetry={() => void loadInit()} />;
  }
  if (!init) return <FormSkeleton />;
  // Form kosong tidak boleh tampil saat Ubah, agar tidak tersimpan sebagai usulan baru.
  if (editId && requestId !== editId) {
    return error ? <ErrorNotice message={error} onRetry={() => void pickRequest(editId)} /> : <FormSkeleton />;
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <FormHeader
        title={editId ? `Ubah ${docName}` : `Tambah ${docName}`}
        description="Susun surat penawaran harga dari request e-procurement atau dari awal."
        backHref={listHref}
        breadcrumbs={[{ label: docName, href: listHref }, { label: editId || "Tambah" }]}
        actions={
          saved ? (
            <ActionButton type="button" variant="outline" onClick={() => setPreview(true)}>
              <FileText className="size-4" aria-hidden />
              Lihat PDF
            </ActionButton>
          ) : null
        }
      />

      {error && !cartOpen ? <ErrorNotice message={error} /> : null}

      <FormSection title="1. Nomor Surat & Request (Opsional)">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormRow label="No. Surat (Manual)" htmlFor="proposal-no-surat">
            <Input
              id="proposal-no-surat"
              placeholder="Kosongkan untuk otomatis"
              value={draft.noSuratManual}
              onChange={(e) => set({ noSuratManual: e.target.value })}
            />
            {saved ? <p className="text-xs text-muted-foreground">Nomor saat ini: {saved.noSurat}</p> : null}
          </FormRow>
          <FormRow label="No. Request" htmlFor="proposal-request">
            <MultiSelectFilter
              single
              id="proposal-request"
              label="No. Request"
              placeholder={loadingRequest ? "Memuat request..." : "Ketik/pilih No Request"}
              searchPlaceholder="Cari no. request atau pemohon..."
              emptyText="Request tidak ditemukan"
              disabled={loadingRequest || !!editId}
              value={requestId ? [requestId] : []}
              onChange={([id]) => void pickRequest(id ?? "")}
              options={init.requests.map((r) => ({
                value: r.requestId,
                label: [r.requestId, r.pemohon, r.noSurat && `Revisi ${r.noSurat}`].filter(Boolean).join(" · "),
              }))}
            />
            <p className="text-xs text-muted-foreground">
              {editId
                ? "No. Request tidak bisa diganti saat mengubah usulan."
                : "Pilih request yang sudah punya usulan untuk merevisinya."}
            </p>
          </FormRow>
          <div className="sm:col-span-2">
            <FormRow label="Catatan" htmlFor="proposal-catatan">
              <Textarea
                id="proposal-catatan"
                disabled
                rows={2}
                value={note}
                placeholder="Catatan otomatis dari No Request..."
              />
            </FormRow>
          </div>
        </div>
      </FormSection>

      <FormSection title={qms ? "2. Sales, Bendera, Segmen & Pemohon" : "2. Sales, Perusahaan, Segmen & Pemohon"}>
        <div className={qms ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" : "grid grid-cols-1 gap-4 sm:grid-cols-2"}>
          <FormRow label="Nama Sales" htmlFor="proposal-sales">
            <SelectField
              id="proposal-sales"
              value={ownSalesId || draft.salesUserId || AUTO_SALES}
              disabled={!!ownSalesId}
              onChange={(id) => set({ salesUserId: id === AUTO_SALES ? "" : id })}
              options={[
                { value: AUTO_SALES, label: "Otomatis (pemilik request, atau saya)" },
                ...init.sales.map((s) => ({
                  value: s.userId,
                  label: isRole(s.role) ? `${s.fullName} (${ROLE_LABELS[s.role]})` : s.fullName,
                })),
              ]}
            />
          </FormRow>
          <FormRow label={qms ? "Bendera" : "Perusahaan Penerbit"} htmlFor="proposal-perusahaan" required error={headerErrors.perusahaan}>
            <SelectField
              id="proposal-perusahaan"
              placeholder={qms ? "Pilih bendera" : "Pilih perusahaan"}
              value={draft.perusahaan}
              aria-invalid={!!headerErrors.perusahaan}
              onChange={(key) => changeCompany(key as Draft["perusahaan"])}
              options={QUOTATION_COMPANIES.filter((c) => qms || c.key !== "efisien").map((c) => ({ value: c.key, label: c.name }))}
            />
          </FormRow>
          <FormRow label="Segmen" htmlFor="proposal-segmen" required error={headerErrors.segmen}>
            <SelectField
              id="proposal-segmen"
              placeholder="Pilih segmen"
              value={draft.segmen}
              aria-invalid={!!headerErrors.segmen}
              onChange={(segmen) => {
                set({ segmen });
                if (!activeSalesSegment(salesSegments, segmen)) changeMode(modeForSegment(segmen));
              }}
              options={PROPOSAL_SEGMENTS.map((s) => ({ value: s.key, label: s.key }))}
            />
          </FormRow>
          <FormRow label="Tanggal Surat" htmlFor="proposal-tanggal" required error={headerErrors.tanggalSurat}>
            <DateField
              ariaLabel="Tanggal surat"
              invalid={!!headerErrors.tanggalSurat}
              value={draft.tanggalSurat}
              onChange={(tanggalSurat) => set({ tanggalSurat })}
              className="text-sm font-normal rounded-xl"
            />
          </FormRow>
          <div className={qms ? undefined : "sm:col-span-2"}>
            <FormRow label="Nama Pemohon (Entity)" htmlFor="proposal-pemohon" required error={headerErrors.pemohon}>
              <Input
                id="proposal-pemohon"
                placeholder="PT Contoh Sejahtera"
                value={draft.pemohon}
                aria-invalid={!!headerErrors.pemohon}
                onChange={(e) => set({ pemohon: e.target.value })}
              />
            </FormRow>
          </div>
          <div className={qms ? undefined : "sm:col-span-2"}>
            <FormRow label="Lokasi" htmlFor="proposal-lokasi">
              <MultiSelectFilter
                single
                id="proposal-lokasi"
                label="Lokasi"
                placeholder="Pilih lokasi tempat pemasangan"
                searchPlaceholder="Cari kabupaten/kota atau provinsi..."
                emptyText={locations ? "Lokasi tidak ditemukan" : "Data lokasi gagal dimuat"}
                value={draft.lokasi ? [draft.lokasi] : []}
                onChange={([lokasi]) => set({ lokasi: lokasi ?? "" })}
                options={(locations ?? []).map((l) => ({ value: l.label, label: l.label }))}
              />
            </FormRow>
          </div>
        </div>
      </FormSection>

      {qms ? (
        // Sales memakai mode otomatis dari segmen; role lain masih bisa mengubahnya.
        me?.role !== "SALES" ? (
          <FormSection title="3. Mode Harga">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormRow label="Mode Harga" htmlFor="proposal-mode">
            <SelectField
              id="proposal-mode"
              value={draft.modeHarga}
              onChange={(v) => changeMode(parsePriceMode(v))}
              disabled={!!segmentMode && !saved}
              options={PRICE_MODES}
            />
          </FormRow>
            </div>
          </FormSection>
        ) : null
      ) : (
      <FormSection title="3. Pengaturan Tampilan & Harga">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormRow label="Mode Harga" htmlFor="proposal-mode">
            <SelectField
              id="proposal-mode"
              value={draft.modeHarga}
              onChange={(v) => changeMode(parsePriceMode(v))}
              disabled={!!segmentMode && !saved}
              options={PRICE_MODES}
            />
          </FormRow>
          <YesNoField
            id="proposal-tkdn"
            label="Tampilkan TKDN+BMP"
            value={draft.showTkdn}
            onChange={(showTkdn) => set({ showTkdn })}
          />
          <YesNoField
            id="proposal-link"
            label="Tampilkan Link Produk"
            value={draft.showLink}
            onChange={(showLink) => set({ showLink })}
          />
          <YesNoField
            id="proposal-tayang"
            label="Tampilkan Harga Tayang"
            value={draft.showHargaTayang}
            onChange={(showHargaTayang) => set({ showHargaTayang })}
          />
        </div>
      </FormSection>
      )}

      {qms ? (
        <>
          <CatalogCardPicker
            key={`main-${draft.perusahaan}-${saved?.updatedAt ?? ""}`}
            title={`${qmsNo(4)}. Pilih Main Product${salesSegment ? ` (${priceLabelForSalesSegment(salesSegment)})` : ""}`}
            penyedia={draft.perusahaan || undefined}
            fixedKategori={MAIN_PRODUCT}
            {...catalogCards}
          />
          <CatalogCardPicker
            key={`other-${saved?.updatedAt ?? ""}`}
            title={`${qmsNo(5)}. Pilih Produk Lainnya`}
            excludeKategori={MAIN_PRODUCT}
            {...catalogCards}
          />
        </>
      ) : (
        <FormSection title="4. Pilih Produk">
          <CatalogPicker key={String(saved?.updatedAt ?? "")} mode={draft.modeHarga} onAdd={addCatalogProduct} />
        </FormSection>
      )}

      <FormSection title={qms ? `${qmsNo(6)}. Tambah Produk Manual` : "5. Tambah Produk Manual"}>
        <ManualProductForm
          history={init.manualProducts}
          onAdd={(item) => {
            setItems((items) => [...items, { ...item, id: newId() }]);
            setToast(`${item.nama} masuk keranjang`);
          }}
        />
      </FormSection>

      <FormSection title={qms ? `${qmsNo(7)}. Term & Condition` : "6. Term & Condition"}>
        {/* key: kelompok yang terbuka kembali ke bawaan saat ganti request. */}
        <TermsPicker key={requestId} value={draft.terms} onChange={(terms) => set({ terms })} columns={qms ? 3 : 1} />
      </FormSection>

      <StickyBar>
        <p className="text-sm text-muted-foreground">
          {draft.items.length} produk ·{" "}
          <span className="font-semibold text-foreground tabular-nums">{formatRupiah(total)}</span>
        </p>
        <ActionButton type="button" onClick={() => setCartOpen(true)}>
          <ShoppingCart className="size-4" aria-hidden />
          Buka Keranjang
        </ActionButton>
      </StickyBar>

      {cartOpen ? (
        <CartDialog
          title="Keranjang Penawaran"
          description="Total hanya menghitung Penawaran Produk Utama."
          onClose={() => setCartOpen(false)}
          footer={
            <>
              {error ? <ErrorNotice message={error} className="w-full" /> : null}
              <ActionButton type="button" variant="outline" onClick={() => setCartOpen(false)} disabled={saving}>
                Tutup
              </ActionButton>
              <ActionButton type="button" onClick={() => void save()} disabled={saving || draft.items.length === 0}>
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                {saved ? "Simpan Revisi (PDF)" : "Generate Surat (PDF)"}
              </ActionButton>
            </>
          }
        >
          {draft.items.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="Belum ada produk dipilih"
              description="Tambahkan dari daftar produk atau isi produk manual."
            />
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  Urutkan:
                  <SelectField
                    aria-label="Urutkan keranjang"
                    value=""
                    onChange={(value) => {
                      const sort = SORTS.find((s) => s.value === value);
                      if (sort) setItems((items) => [...items].sort(sort.compare));
                    }}
                    options={SORTS}
                    className="w-52"
                  />
                </div>
                <p className="text-xs text-muted-foreground">Drag item untuk menggeser urutan</p>
              </div>

              <Sortable
                value={draft.items}
                onValueChange={(items) => set({ items })}
                getItemValue={(item) => item.id}
                role="list"
                className="flex flex-col gap-3"
              >
                {draft.items.map((item, index) => (
                  // Fokus keyboard ada di tombol geser, bukan di seluruh kartu.
                  <SortableItem key={item.id} value={item.id} role="listitem" tabIndex={-1}>
                    <CartItem
                      item={item}
                      errors={fieldErrors?.items[item.id]}
                      index={index}
                      catalog={item.produkId ? catalog[item.produkId] : undefined}
                      mode={draft.modeHarga}
                      onChange={(patch) =>
                        setItems((items) => items.map((i) => (i.id === item.id ? { ...i, ...patch } : i)))
                      }
                      onRemove={() => setItems((items) => items.filter((i) => i.id !== item.id))}
                    />
                  </SortableItem>
                ))}
              </Sortable>

              <FormSection title="Total & pengaturan PDF">
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-3 text-base font-semibold">
                    <span>Total Penawaran</span>
                    <span className="tabular-nums">{formatRupiah(total)}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormRow label="Lokasi Gambar" htmlFor="proposal-lokasi-gambar" error={headerErrors.lokasiGambar}>
                      <SelectField
                        id="proposal-lokasi-gambar"
                        disabled={attachments === 0}
                        value={attachments ? draft.lokasiGambar : ""}
                        aria-invalid={!!headerErrors.lokasiGambar}
                        onChange={(v) => set({ lokasiGambar: v as Draft["lokasiGambar"] })}
                        options={IMAGE_PLACEMENTS}
                      />
                      {attachments ? null : (
                        <p className="text-xs text-muted-foreground">Belum ada gambar dilampirkan.</p>
                      )}
                    </FormRow>
                    <FormRow label="Tata Letak PDF (Grid Gambar)" htmlFor="proposal-kolom">
                      <SelectField
                        id="proposal-kolom"
                        disabled={attachments < 2 || draft.lokasiGambar === "inline"}
                        value={attachments === 0 ? "" : String(attachments === 1 ? 1 : draft.kolomLampiran)}
                        onChange={(v) => set({ kolomLampiran: Number(v) as Draft["kolomLampiran"] })}
                        options={GRID_COLUMNS}
                      />
                      {attachments === 1 ? (
                        <p className="text-xs text-muted-foreground">Satu gambar selalu 1 kolom.</p>
                      ) : null}
                    </FormRow>
                  </div>
                  {qms ? (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <YesNoField id="proposal-tkdn" label="Tampilkan TKDN+BMP" value={draft.showTkdn} onChange={(showTkdn) => set({ showTkdn })} />
                      <YesNoField id="proposal-link" label="Tampilkan Link Produk" value={draft.showLink} onChange={(showLink) => set({ showLink })} />
                      <YesNoField id="proposal-tayang" label="Tampilkan Harga Tayang" value={draft.showHargaTayang} onChange={(showHargaTayang) => set({ showHargaTayang })} />
                    </div>
                  ) : null}
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={draft.showTotal}
                      onCheckedChange={(checked) => set({ showTotal: checked === true })}
                    />
                    Tampilkan Total Penawaran di PDF
                  </label>
                </div>
              </FormSection>
            </div>
          )}
        </CartDialog>
      ) : null}

      {preview && saved ? (
        <ProposalPreview requestId={requestId} proposal={saved} onClose={() => setPreview(false)} />
      ) : null}
      {toast ? <Toast key={toast} message={toast} onDone={() => setToast("")} /> : null}
      {invalid ? <Toast key={invalid.id} tone="error" duration={4000} message={invalid.message} onDone={clearInvalid} /> : null}
    </div>
  );
}

/** `listHref`: tujuan tombol kembali; bawaannya halaman daftar lama. Dengan `qms` kerangkanya memakai gaya portal QMS. */
export function ProposalFormPage({ editId, listHref, qms = false }: { editId?: string; listHref?: string; qms?: boolean }) {
  const { user, loading } = useSession();

  const body = loading ? null : user && !(PROPOSAL_ROLES as readonly string[]).includes(user.role) ? (
    <EmptyState title="Tidak ada akses" description="Halaman ini untuk Sales, Leader, dan Admin." />
  ) : (
    <ProposalForm key={editId ?? ""} editId={editId} listHref={listHref} />
  );

  return (
    <FormUiProvider value={qms ? "qms" : "legacy"}>
      {qms ? (
        body
      ) : (
        <div className="min-h-screen bg-blue-50">
          <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6">{body}</div>
        </div>
      )}
    </FormUiProvider>
  );
}
