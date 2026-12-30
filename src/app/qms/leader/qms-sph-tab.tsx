"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { ProductPhotoThumb } from "@/components/ui/product-photo-thumb";
import { normalizeBrandKey } from "@/lib/eproc-product-fields";
import { formatRupiah } from "@/lib/format-rupiah";
import { loadPdfImage } from "@/lib/load-pdf-image";
import {
  alternativeLines,
  groupQuotationItems,
  isIssuable,
  quotationFileName,
  requestSalesOf,
  signerFor,
  type QuotationGroup,
  type QuotationItem,
  type QuotationLine,
  sellingPrice,
} from "@/lib/quotation";
import type { LetterLine } from "@/lib/quotation-pdf";
import { defaultTerms } from "@/lib/sales-proposal";

import { TermsPicker } from "@/components/sales-proposal/terms-picker";
import { LegacyEmbed } from "@/components/ui/legacy-embed";
import { EmptyRow } from "@/components/ui/panel";

export type SphRequest = {
  requestId: string;
  requestor?: string;
  createdBy?: { role?: string; userId?: string; fullName?: string };
  assignedTo?: { role?: string; userId?: string; fullName?: string };
  pemohon?: string;
  lokasi?: string;
  statusAkhir?: string | null;
  items?: QuotationItem[];
  brandPhotos?: Record<string, string>;
  brandThumbs?: Record<string, string>;
  /** T&C surat penawaran; kosong = bawaan usulan sales. */
  termsSph?: string[];
};

type Placement = "lampiran" | "inline";
type Columns = 1 | 2 | 3;
/** `issued` false = pratinjau: nomor surat belum diterbitkan dan email belum dikirim. */
type Letter = { url: string; blob: Blob; fileName: string; number: string; signed: boolean; issued: boolean };
type Issued = { key: string; number: string; issuedAt: string };

const altPrice = (item: { kategori?: string }, alt: { qty?: number | string; realisasiPengajuan?: number | string }) => {
  const qty = Number(alt.realisasiPengajuan) || Number(alt.qty) || 0;
  const { price } = sellingPrice({ ...alt, kategori: item.kategori }, qty);
  return price > 0 ? formatRupiah(price) : "-";
};

const lineQtyLabel = (qty: unknown, realisasi: unknown) => String(realisasi === "" || realisasi == null ? (qty ?? "-") : realisasi) || "-";

/** Foto di storage lewat penyaji aplikasi memakai proxy agar PDF tidak terkena CORS; data lama dipakai apa adanya. */
const pdfPhotoUrl = (url: string) => (url.startsWith("/api/e-procurement/requests/") ? `${url}&proxy=1` : url);

async function buildLetter(
  request: SphRequest,
  group: QuotationGroup,
  /** `existing` = nomor yang sudah terbit; dipakai apa adanya tanpa menerbitkan. */
  opts: { placement: Placement; columns: Columns; skipPhotos: ReadonlySet<string>; issue: boolean; existing?: Issued },
): Promise<Letter> {
  const company = group.company;
  const sales = requestSalesOf(request);
  if (!company) throw new Error(`Kop surat ${group.label} belum tersedia`);

  // Pustaka PDF dimuat saat dipakai saja agar halaman detail tetap ringan.
  const { buildQuotationPdf } = await import("@/lib/quotation-pdf");
  let issued: Issued = opts.existing ?? { key: company.key, number: "(pratinjau, belum terbit)", issuedAt: new Date().toISOString() };
  if (opts.issue && !opts.existing) {
    const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(request.requestId)}/quotations`, {
      method: "POST",
      credentials: "include",
    });
    const json = (await res.json().catch(() => ({}))) as { data?: Issued[]; error?: string };
    if (!res.ok) throw new Error(json.error ?? "Gagal menerbitkan nomor surat");
    const found = json.data?.find((d) => d.key === company.key);
    if (!found) throw new Error(`Nomor surat ${company.name} tidak diterima. Coba lagi.`);
    issued = found;
  }

  const [kop, signature] = await Promise.all([
    loadPdfImage(encodeURI(company.kopPath)),
    loadPdfImage(`/api/e-procurement/quotation-signatures/${company.key}?userId=${sales.userId}`),
  ]);
  if (!kop) throw new Error(`Kop surat ${company.name} tidak ditemukan`);

  const withImages = (list: QuotationLine[]): Promise<LetterLine[]> =>
    Promise.all(
      list.map(async (line) => {
        const key = line.photoKey ?? normalizeBrandKey(line.name);
        const source = request.brandPhotos?.[key];
        if (!source || opts.skipPhotos.has(key)) return line;
        const image = await loadPdfImage(pdfPhotoUrl(source)).catch(() => null);
        return image ? { ...line, images: [{ ...image, caption: line.name }] } : line;
      }),
    );
  const [lines, alternatives] = await Promise.all([withImages(group.lines), withImages(alternativeLines(request.items ?? [], group))]);

  const fileName = quotationFileName(request.pemohon ?? "", request.requestId, undefined);
  const pdf = buildQuotationPdf({
    title: fileName.replace(/\.pdf$/, ""),
    companyName: company.name,
    number: issued.number,
    issuedAt: new Date(issued.issuedAt),
    requestId: request.requestId,
    pemohon: request.pemohon ?? "",
    lokasi: request.lokasi ?? "",
    signer: signerFor(company, sales.name, sales.role),
    lines,
    alternativeLines: alternatives,
    terms: request.termsSph ?? defaultTerms(),
    total: group.total,
    tableColor: company.tableColor,
    kop,
    signature,
    images: { inline: opts.placement === "inline", columns: opts.columns },
  });
  const blob = pdf.output("blob");
  return {
    url: URL.createObjectURL(blob),
    blob,
    issued: opts.issue,
    fileName: quotationFileName(request.pemohon ?? "", request.requestId, company.name),
    number: issued.number,
    signed: signature !== null,
  };
}

/** Request beserta surat yang sudah terbit (satu per penyedia); tidak menerbitkan nomor baru. */
async function loadIssued(requestId: string) {
  const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(requestId)}/quotations`, { cache: "no-store", credentials: "include" });
  const json = (await res.json().catch(() => ({}))) as { data?: SphRequest & { quotations?: Issued[] }; error?: string };
  if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal memuat surat penawaran");
  const data = json.data;
  const letters = groupQuotationItems(data.items ?? [])
    .filter(isIssuable)
    .flatMap((group) => {
      const existing = data.quotations?.find((q) => q.key === group.company?.key);
      return existing ? [{ group, existing }] : [];
    });
  if (letters.length === 0) throw new Error("Surat penawaran belum diterbitkan Leader Specialist");
  return { data, letters };
}

const issuedLetter = (data: SphRequest, group: QuotationGroup, existing: Issued) =>
  buildLetter(data, group, { placement: "lampiran", columns: 1, skipPhotos: new Set(), issue: false, existing });

/** PDF SPH terbit untuk satu penyedia; pemanggil yang membebaskan `url`. */
export async function sphLetter(requestId: string, companyKey: string) {
  const { data, letters } = await loadIssued(requestId);
  const found = letters.find((l) => l.existing.key === companyKey);
  if (!found) throw new Error("Surat penawaran penyedia ini tidak tersedia");
  return issuedLetter(data, found.group, found.existing);
}

/** Unduh SPH (satu PDF per penyedia) dengan nomor yang sudah diterbitkan Leader Specialist. */
export async function downloadSph(requestId: string) {
  const { data, letters } = await loadIssued(requestId);
  for (const { group, existing } of letters) {
    const letter = await issuedLetter(data, group, existing);
    const link = document.createElement("a");
    link.href = letter.url;
    link.download = letter.fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(letter.url), 60_000);
  }
}

/** Kirim PDF SPH yang baru terbit ke penerima terkait (Leader, Sales, Admin Procurement, Admin Purchasing). */
async function emailLetter(requestId: string, group: QuotationGroup, letter: Letter): Promise<{ ok: boolean; message: string }> {
  const form = new FormData();
  form.append("file", letter.blob, letter.fileName);
  form.append("number", letter.number);
  form.append("company", group.key);
  try {
    const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(requestId)}/sph-email`, {
      method: "POST",
      credentials: "include",
      body: form,
    });
    const json = (await res.json().catch(() => ({}))) as { data?: { sent: number; total: number; skipped?: string }; error?: string };
    if (!res.ok || !json.data) return { ok: false, message: json.error ?? "Gagal mengirim email" };
    if (json.data.skipped) return { ok: false, message: json.data.skipped };
    const { sent, total } = json.data;
    return sent === total ? { ok: true, message: `Email terkirim ke ${sent} penerima.` } : { ok: false, message: `hanya ${sent} dari ${total} penerima` };
  } catch {
    return { ok: false, message: "jaringan bermasalah" };
  }
}

function ProviderCard({
  group,
  letter,
  busy,
  error,
  onPreview,
  onGenerate,
}: {
  group: QuotationGroup;
  letter?: Letter;
  busy: boolean;
  error?: string;
  onPreview: () => void;
  onGenerate: () => void;
}) {
  const issuable = isIssuable(group);
  const reason = !group.company
    ? `Belum ada kop surat untuk penyedia "${group.label}".`
    : group.incomplete.length > 0
      ? `Isi harga penawaran dan jumlah untuk: ${group.incomplete.join(", ")}.`
      : null;

  return (
    <div className="item-card">
      <div className="item-card-head">
        <h3>{group.label}</h3>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="secondary-button" disabled={!issuable || busy} onClick={onPreview}>
            Preview SPH
          </button>
          <button type="button" className="primary-button" disabled={!issuable || busy} onClick={onGenerate}>
            {busy ? "Memproses…" : "Generate SPH"}
          </button>
        </div>
      </div>
      <dl className="kv-grid">
        <div className="kv"><dt>Barang</dt><dd>{group.lines.length}</dd></div>
        <div className="kv"><dt>Total Penawaran</dt><dd>{formatRupiah(group.total)}</dd></div>
        {letter && <div className="kv"><dt>Nomor Surat</dt><dd>{letter.number}</dd></div>}
        {letter && !letter.issued && <div className="kv"><dt>Status</dt><dd>Pratinjau (belum diterbitkan, email belum dikirim)</dd></div>}
      </dl>
      {reason && <p className="field-hint" style={{ marginTop: 12 }}>{reason}</p>}
      {error && <div className="error-box" role="alert" style={{ marginTop: 16, marginBottom: 0 }}>{error}</div>}
      {letter && (
        <div className="sph-preview">
          <div className="sph-preview-bar">
            <span>{letter.signed ? letter.fileName : "Gambar tanda tangan belum tersedia"}</span>
            <a className="secondary-button" href={letter.url} download={letter.fileName}>Download PDF</a>
          </div>
          {/* Toolbar bawaan disembunyikan: unduhannya tidak memakai nama file yang benar. */}
          <iframe src={`${letter.url}#toolbar=0&view=FitH`} title={`Preview surat penawaran ${group.label}`} />
        </div>
      )}
    </div>
  );
}

/** Tab Generate SPH: surat penawaran per penyedia dari barang Done, dengan pengaturan gambar seperti Usulan Sales. */
export function SphTab({ request, notify, onTermsSaved, onAltShown }: { request: SphRequest; notify: (m: string, tone?: "success" | "error") => void; onTermsSaved: (terms: string[]) => void; onAltShown?: (id: string, index: number, show: boolean) => void }) {
  const groups = useMemo(() => groupQuotationItems(request.items ?? []), [request.items]);
  const [placement, setPlacement] = useState<Placement>("lampiran");
  const [columns, setColumns] = useState<Columns>(1);
  const [skipPhotos, setSkipPhotos] = useState<ReadonlySet<string>>(new Set());
  const [letters, setLetters] = useState<Record<string, Letter>>({});
  const [busyKey, setBusyKey] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const urls = useRef<string[]>([]);
  const savedTerms = request.termsSph ?? defaultTerms();
  const [terms, setTerms] = useState<string[]>(savedTerms);
  const [altBusy, setAltBusy] = useState("");

  const alternatives = useMemo(
    () =>
      (request.items ?? []).flatMap((item) =>
        (item.produkAlternatif ?? []).map((alt, index) => ({ item, alt, index, key: `${item.id ?? ""}:${index}` })),
      ),
    [request.items],
  );

  /** Pilihan "Tampilkan di SPH" langsung tersimpan; tidak perlu tombol simpan. */
  async function toggleAlt(id: string | undefined, index: number, show: boolean) {
    if (!id) return;
    const key = `${id}:${index}`;
    setAltBusy(key);
    try {
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(request.requestId)}/approval`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ altShow: { id, index, show } }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Gagal menyimpan pilihan");
      onAltShown?.(id, index, show);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menyimpan pilihan", "error");
    } finally {
      setAltBusy("");
    }
  }

  useEffect(() => {
    const held = urls.current;
    return () => held.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const photos = useMemo(() => {
    const seen = new Set<string>();
    return groups.flatMap((g) =>
      g.lines.flatMap((line) => {
        const key = line.photoKey ?? normalizeBrandKey(line.name);
        const full = request.brandPhotos?.[key];
        if (!full || seen.has(key)) return [];
        seen.add(key);
        return [{ key, name: line.name, provider: g.label, full, thumb: request.brandThumbs?.[key] }];
      }),
    );
  }, [groups, request.brandPhotos, request.brandThumbs]);

  const selected = photos.filter((p) => !skipPhotos.has(p.key)).length;
  const columnsLocked = selected < 2 || placement === "inline";

  function togglePhoto(key: string) {
    setSkipPhotos((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  /** `issue` false = pratinjau saja; true = terbitkan nomor surat lalu kirim PDF lewat email. */
  async function generate(group: QuotationGroup, issue: boolean) {
    setBusyKey(group.key);
    setErrors((e) => ({ ...e, [group.key]: "" }));
    try {
      // T&C tersimpan otomatis saat surat dibuat; tidak ada tombol simpan terpisah.
      const clean = terms.map((t) => t.trim()).filter(Boolean);
      if (JSON.stringify(clean) !== JSON.stringify(savedTerms)) {
        const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(request.requestId)}/approval`, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ terms: clean }),
        });
        const json = (await res.json().catch(() => ({}))) as { data?: { terms: string[] }; error?: string };
        if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan Term & Condition");
        onTermsSaved(json.data.terms);
      }
      const letter = await buildLetter({ ...request, termsSph: clean }, group, {
        placement,
        columns: selected < 2 ? 1 : columns,
        skipPhotos,
        issue,
      });
      const old = letters[group.key];
      if (old) URL.revokeObjectURL(old.url);
      urls.current.push(letter.url);
      setLetters((l) => ({ ...l, [group.key]: letter }));
      if (!issue) return notify(`Pratinjau surat ${group.label} siap`);

      const sent = await emailLetter(request.requestId, group, letter);
      if (sent.ok) notify(`SPH ${group.label} terbit. ${sent.message}`);
      else notify(`SPH ${group.label} terbit, tetapi email gagal: ${sent.message}`, "error");
    } catch (e) {
      setErrors((er) => ({ ...er, [group.key]: e instanceof Error ? e.message : "Gagal membuat PDF" }));
    } finally {
      setBusyKey("");
    }
  }

  const items = request.items ?? [];
  const total = groups.reduce((sum, g) => sum + g.total, 0);
  const overview: [string, string][] = [
    ["Request Number", request.requestId],
    ["Pemohon", request.pemohon || "-"],
    ["Lokasi", request.lokasi || "-"],
    ["Status Akhir", request.statusAkhir || "-"],
    ["Penyedia", String(groups.length)],
    ["Total Penawaran", formatRupiah(total)],
  ];

  return (
    <div className="sph-tab">
      <div className="panel-body">
        <h3 className="form-section">Overview</h3>
        <dl className="kv-grid">
          {overview.map(([k, v]) => <div className="kv" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <p className="section-note" style={{ marginTop: 12 }}>{items.length} barang di request, {groups.reduce((n, g) => n + g.lines.length, 0)} masuk surat (hanya yang Done).</p>
      </div>

      {groups.length === 0 ? (
        <div className="section-divider"><EmptyRow text="Belum ada barang Done yang punya penyedia, jadi surat penawaran belum bisa dibuat." /></div>
      ) : (
      <>
      <div className="panel-body section-divider">
        <h3 className="form-section">Term &amp; Condition</h3>
        <p className="section-note">Tertulis di surat penawaran dan tersimpan otomatis saat Preview atau Generate SPH.</p>
        <LegacyEmbed>
          <TermsPicker value={terms} onChange={setTerms} columns={3} />
        </LegacyEmbed>
      </div>

      <div className="panel-body section-divider">
        <h3 className="form-section">Produk Alternatif</h3>
        {alternatives.length === 0 ? (
          <p className="section-note" style={{ margin: 0 }}>Belum ada produk alternatif di request ini.</p>
        ) : (
          <>
            <p className="section-note">Centang produk yang ingin ditampilkan di surat penawaran. Tersimpan otomatis.</p>
            <div className="table-wrap" tabIndex={0}>
              <table className="stack">
                <thead>
                  <tr>{["No.", "Merek", "Barang Utama", "Qty", "Harga Jual Satuan", "Vendor", "Tampilkan di SPH"].map((h) => <th key={h}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {alternatives.map(({ item, alt, index, key }, i) => (
                    <tr key={key}>
                      <td data-label="No.">{i + 1}</td>
                      <td data-label="Merek" data-primary="">{alt.merek || "-"}</td>
                      <td data-label="Barang Utama">{item.merek || item.subKategori || "-"}</td>
                      <td data-label="Qty">{lineQtyLabel(alt.qty, alt.realisasiPengajuan)}</td>
                      <td data-label="Harga Jual Satuan">{altPrice(item, alt)}</td>
                      <td data-label="Vendor">{alt.vendorAdminItem || "-"}</td>
                      <td data-label="Tampilkan di SPH">
                        <input
                          type="checkbox"
                          aria-label={`Tampilkan produk alternatif ${alt.merek || i + 1} di SPH`}
                          checked={alt.tampilkanSph === true}
                          disabled={altBusy !== "" || !item.id}
                          onChange={(e) => void toggleAlt(item.id, index, e.target.checked)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="panel-body section-divider">
        <h3 className="form-section">Pengaturan Gambar</h3>
        <p className="section-note">
          Berlaku untuk semua surat di bawah. Hanya barang berstatus Done yang masuk surat, satu surat per penyedia.
        </p>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="sph-placement">Lokasi Gambar</label>
            <select id="sph-placement" disabled={selected === 0} value={selected === 0 ? "" : placement} onChange={(e) => setPlacement(e.target.value as Placement)}>
              {selected === 0 && <option value="">Tidak ada gambar dipilih</option>}
              <option value="lampiran">Halaman lampiran</option>
              <option value="inline">Di dalam tabel</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="sph-columns">Tata Letak PDF (Grid Gambar)</label>
            <select id="sph-columns" disabled={columnsLocked} value={selected < 2 ? 1 : columns} onChange={(e) => setColumns(Number(e.target.value) as Columns)}>
              <option value={1}>1 kolom</option>
              <option value={2}>2 kolom</option>
              <option value={3}>3 kolom</option>
            </select>
            {selected < 2 && selected > 0 && <p className="field-hint">Satu gambar selalu 1 kolom.</p>}
            {placement === "inline" && selected > 0 && <p className="field-hint">Grid hanya berlaku untuk halaman lampiran.</p>}
          </div>
        </div>
      </div>

      <div className="panel-body section-divider">
        <h3 className="form-section">Foto Produk</h3>
        {photos.length === 0 ? (
          <p className="section-note" style={{ margin: 0 }}>Request ini belum punya foto produk, jadi surat dibuat tanpa gambar.</p>
        ) : (
          <>
            <p className="section-note">Pilih foto yang disertakan di surat.</p>
            <ul className="sph-photos">
              {photos.map((p) => (
                <li key={p.key}>
                  <label>
                    <input type="checkbox" checked={!skipPhotos.has(p.key)} onChange={() => togglePhoto(p.key)} />
                    <span className="sph-photo-name"><strong>{p.name}</strong><small>{p.provider}</small></span>
                  </label>
                  <ProductPhotoThumb full={p.full} thumb={p.thumb} alt={`foto produk ${p.name}`} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="sph-providers">
        {groups.map((g) => (
          <ProviderCard
            key={g.key}
            group={g}
            letter={letters[g.key]}
            busy={busyKey === g.key}
            error={errors[g.key]}
            onPreview={() => void generate(g, false)}
            onGenerate={() => void generate(g, true)}
          />
        ))}
      </div>
      </>
      )}
    </div>
  );
}
