"use client";

import { BadgePercent, ClipboardCheck, Pencil, Trash2, Undo2, Unlink } from "lucide-react";
import Link from "next/link";
import { use, useEffect, useState } from "react";

import { AsyncState, ErrorBox } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { IconAction } from "@/components/ui/icon-action";
import { StatGrid } from "@/components/ui/stat-grid";
import { Tabs } from "@/components/ui/tabs";
import { ToneBadge } from "@/components/ui/tone-badge";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import {
  NEGOTIATION_LABELS,
  NEGOTIATION_STATUSES,
  PR_LABELS,
  REQUEST_LABELS,
  REVIEW_LABELS,
  activePr,
  isLowMargin,
  sellingPrice,
} from "@/lib/procurement";
import { QUOTATION_COMPANIES } from "@/lib/quotation";

import { ActivityTable } from "../activity-table";
import { PriceCell } from "../price-cell";
import { useSession } from "@/components/session/SessionProvider";
import { PR_TONES, REQUEST_TONES, api, canOpen, percent, send, type Config, type ProjectDetail, type Source } from "../shared";
import { StatusBadge } from "../ui";
import { DokumenTab } from "./dokumen-tab";

type Item = ProjectDetail["items"][number];

const TABS = {
  referensi: "Referensi",
  deal: "Deal & Negosiasi",
  costing: "Costing & Margin",
  kontrak: "Kontrak",
  pr: "PR",
  dokumen: "Dokumen Kontrak",
  riwayat: "Riwayat",
} as const;
type Tab = (typeof TABS)[keyof typeof TABS];

type Field = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "datetime-local" | "textarea" | "select" | "checks";
  value?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
};
type Form = { title: string; subtitle?: string; body: Record<string, unknown>; fields: Field[] };
type Act = (body: Record<string, unknown>) => Promise<boolean>;

function FormModal({ form, busy, error, onClose, onSubmit }: {
  form: Form;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: Act;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(form.fields.map((f) => [f.name, f.value ?? ""])),
  );
  const incomplete = form.fields.some((f) => f.required && !values[f.name]?.trim());
  return (
    <Modal title={form.title} kicker={form.subtitle} onClose={onClose} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!incomplete) void onSubmit({ ...form.body, ...values });
        }}
      >
        {error && <ErrorBox message={error} />}
        <div className="form-grid">
          {form.fields.map((f) => {
            const props = {
              id: `f-${f.name}`,
              value: values[f.name],
              required: f.required,
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
                setValues((v) => ({ ...v, [f.name]: e.target.value })),
            };
            return (
              <div className="field wide" key={f.name}>
                <label htmlFor={props.id}>{f.label}</label>
                {f.type === "checks" ? (
                  // Nilai disimpan sebagai teks, satu pilihan per baris.
                  <div id={props.id} className="check-list" role="group" aria-label={f.label}>
                    {f.options?.map((o) => {
                      const picked = (values[f.name] ?? "").split("\n").filter(Boolean);
                      return (
                        <label key={o.value}>
                          <input
                            type="checkbox"
                            checked={picked.includes(o.value)}
                            onChange={(e) => setValues((v) => ({ ...v, [f.name]: (e.target.checked ? [...picked, o.value] : picked.filter((p) => p !== o.value)).join("\n") }))}
                          />
                          <span className="mono">{o.label}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : f.type === "textarea" ? (
                  <textarea {...props} />
                ) : f.type === "select" ? (
                  <select {...props}>
                    <option value="">Pilih…</option>
                    {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ) : (
                  <input {...props} type={f.type ?? "text"} min={f.type === "number" ? 0 : undefined} />
                )}
              </div>
            );
          })}
        </div>
        <div className="form-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Batal</button>
          <button type="submit" className="primary-button" disabled={busy || incomplete}>{busy ? "Menyimpan…" : "Simpan"}</button>
        </div>
      </form>
    </Modal>
  );
}

const Button = ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" className="secondary-button" {...props}>{children}</button>
);

const itemCell = (item: Item) => (
  <span key="n">
    <strong>{item.nama}</strong>
    <span className="cell-note">{item.qty.toLocaleString("id-ID")} {item.satuan}</span>
    {item.sphNumber && <span className="cell-note mono">{item.sphNumber}</span>}
  </span>
);

const numberField = (name: string, label: string, current: number | null | undefined): Field => ({
  name,
  label,
  type: "number",
  value: current == null ? "" : String(current),
  required: true,
});

type TabProps = { doc: ProjectDetail; released: boolean; busy: boolean; act: Act; open: (form: Form) => void };

function ReferensiTab({ doc, busy, act, open }: TabProps) {
  const locked = busy || doc.status === "BATAL";
  const priceLocked = locked || doc.status === "DEAL";
  const unlinkBlocker =
    doc.status === "DEAL" ? "Harga proyek sudah terkunci (Deal)"
    : activePr(doc) ? "Batalkan PR terlebih dahulu"
    : doc.sphNumbers.length < 2 ? "Proyek harus punya minimal satu SPH"
    : "";
  const unlinkSph = (number: string) => {
    const count = doc.items.filter((i) => i.sphNumber === number).length;
    if (window.confirm(`Lepas SPH ${number} dari proyek? ${count} barang dari SPH ini beserta supplier, validasi, dan harganya ikut terhapus.`)) {
      void act({ action: "removeSph", sphNumber: number });
    }
  };
  return (
    <Panel kicker="Diisi Admin Spesialis (read-only)" title="Referensi Barang & Supplier">
      {doc.items.length === 0 && (
        <div className="panel-body">
          <button type="button" className="primary-button" disabled={locked} onClick={() => void act({ action: "syncItems" })}>
            Ambil barang dari SPH
          </button>
          {doc.status === "BATAL" && <p className="section-note">Proyek berstatus Batal. Ubah status ke Negosiasi dahulu.</p>}
        </div>
      )}
      <DataTable
        rows={doc.items}
        rowKey={(i) => i.itemId}
        empty="Belum ada barang."
        expand={(item) => (
          <dl className="kv-grid">
            <div style={{ gridColumn: "1 / -1" }}>
              <dt>Spesifikasi lengkap</dt>
              <dd style={{ whiteSpace: "pre-wrap" }}>{item.spesifikasi || "-"}</dd>
            </div>
            <div><dt>Jumlah</dt><dd>{item.qty.toLocaleString("id-ID")} {item.satuan}</dd></div>
            <div><dt>Harga SPH per satuan</dt><dd>{formatRupiah(item.hargaJual)}</dd></div>
            <div><dt>Total SPH</dt><dd>{formatRupiah(item.hargaJual === null ? null : item.hargaJual * item.qty)}</dd></div>
          </dl>
        )}
        head={["Barang", "Spesifikasi", "Timestamp Klik", "Supplier & harga beli", "Validasi", "Aksi"]}
        row={(item) => [
          <div key="n">
            {itemCell(item)}
            <span className="cell-note">
              Bendera: {QUOTATION_COMPANIES.find((c) => c.key === item.bendera)?.name ?? "-"}{" "}
              <button type="button" className="text-button" disabled={locked} aria-label={`Ubah bendera ${item.nama}`} onClick={() => open({ title: "Ubah bendera", subtitle: item.nama, body: { action: "setBendera", itemId: item.itemId }, fields: [
                { name: "bendera", label: "Bendera (kop RFQ dan PO)", type: "select", value: item.bendera, options: QUOTATION_COMPANIES.map((c) => ({ value: c.key, label: c.name })), required: true },
                { name: "alasan", label: "Alasan perubahan", type: "textarea", required: true },
              ] })}>
                Ubah
              </button>
            </span>
          </div>,
          <span key="s" className="cell-note spec-preview">{item.spesifikasi || "-"}</span>,
          <div key="k" className="klik-cell">
            <ToneBadge tone={item.waktuKlik ? "completed" : "pending"}>{item.waktuKlik ? "Sudah checkout" : "Belum checkout"}</ToneBadge>
            {item.waktuKlik && <time dateTime={item.waktuKlik}>{fmtDate(item.waktuKlik.slice(0, 10))}, {item.waktuKlik.slice(11)} WIB</time>}
            <div>
              <button type="button" className="text-button" disabled={locked} aria-label={`Isi Timestamp Klik ${item.nama}`} onClick={() => open({ title: "Timestamp Klik", subtitle: item.nama, body: { action: "setKlik", itemId: item.itemId }, fields: [{ name: "waktuKlik", label: "Waktu checkout oleh user (WIB); kosongkan bila belum", type: "datetime-local", value: item.waktuKlik }] })}>
                {item.waktuKlik ? "Ubah waktu" : "Isi waktu"}
              </button>
              {item.linkInaproc && (
                <a className="text-button" href={item.linkInaproc} target="_blank" rel="noreferrer" aria-label={`Buka InaProc ${item.nama}`}>Buka InaProc</a>
              )}
            </div>
          </div>,
          item.offers.length === 0 ? (
            "Belum diisi"
          ) : (
            <span key="o">
              {item.offers.map((o) => {
                const chosen = item.awardedSupplierId === o.supplierId;
                return (
                  <span key={o.supplierId} className="row-actions supplier-offer">
                    <span>{o.supplierName} · {formatRupiah(o.hargaBeli)}</span>
                    <Button disabled={priceLocked} aria-pressed={chosen} onClick={() => void act({ action: "award", itemId: item.itemId, supplierId: chosen ? null : o.supplierId })}>
                      {chosen ? "Terpilih" : "Pilih"}
                    </Button>
                  </span>
                );
              })}
            </span>
          ),
          item.review ? (
            <span key="v">
              <ToneBadge tone={item.review.status === "VALID" ? "completed" : "urgent"}>{REVIEW_LABELS[item.review.status]}</ToneBadge>
              <span className="cell-note">{[item.review.komentar, item.review.by].filter(Boolean).join(" · ")}</span>
            </span>
          ) : (
            "Belum divalidasi"
          ),
          <span key="a" className="row-actions">
            <IconAction
              label={`Validasi ${item.nama}`}
              title="Validasi"
              icon={ClipboardCheck}
              disabled={locked}
              onClick={() =>
                open({
                  title: "Validasi Referensi",
                  subtitle: item.nama,
                  body: { action: "review", itemId: item.itemId },
                  fields: [
                    {
                      name: "status",
                      label: "Hasil",
                      type: "select",
                      required: true,
                      value: item.review?.status,
                      options: Object.entries(REVIEW_LABELS).map(([value, label]) => ({ value, label })),
                    },
                    { name: "komentar", label: "Komentar", type: "textarea", value: item.review?.komentar },
                  ],
                })
              }
            />
            <IconAction
              label={`Lepas SPH ${item.sphNumber ?? doc.sphNumbers[0]}`}
              title={unlinkBlocker || `Lepas SPH ${item.sphNumber ?? doc.sphNumbers[0]}`}
              icon={Unlink}
              disabled={locked || !!unlinkBlocker}
              onClick={() => unlinkSph(item.sphNumber ?? doc.sphNumbers[0])}
            />
          </span>,
        ]}
      />
    </Panel>
  );
}

const dealCell = (item: Item, disabled: boolean, act: Act) => (
  <PriceCell
    key={`deal-${item.itemId}`}
    label={`Deal Price ${item.nama}`}
    value={item.supplierDealPrice}
    disabled={disabled}
    onSave={(dealPrice, note) => act({ action: "setDealPrice", itemId: item.itemId, dealPrice, note })}
  />
);

function DealTab({ doc, busy, act, open }: TabProps) {
  const locked = busy || doc.status === "DEAL" || doc.status === "BATAL";
  return (
    <>
      <Panel
        kicker="Harga nego ke supplier"
        title="Deal Price"
        actions={
          <select aria-label="Status negosiasi" value={doc.status} disabled={busy} onChange={(e) => void act({ action: "setStatus", status: e.target.value })}>
            {NEGOTIATION_STATUSES.map((s) => <option key={s} value={s}>{NEGOTIATION_LABELS[s]}</option>)}
          </select>
        }
      >
        {(doc.status === "DEAL" || doc.status === "BATAL") && (
          <p className="section-note">Harga terkunci. Ubah status ke Negosiasi untuk mengedit.</p>
        )}
        <DataTable
          rows={doc.items}
          rowKey={(i) => i.itemId}
          empty="Belum ada barang."
          head={["Barang", "Harga SPH", "Harga beli referensi", "Deal Price", "Aksi"]}
          row={(item) => {
            const pending = doc.requests.some((r) => r.itemId === item.itemId && r.status === "PENDING");
            const reference = item.offers.find((o) => o.supplierId === item.awardedSupplierId)?.hargaBeli ?? null;
            return [
              itemCell(item),
              formatRupiah(item.hargaJual),
              <PriceCell
                key="b"
                label={`Harga beli referensi ${item.nama}`}
                value={item.hargaBeliReferensi ?? reference}
                reasonRequired={item.hargaBeliReferensi !== null}
                disabled={locked}
                onSave={(hargaBeli, note) => act({ action: "setHargaBeli", itemId: item.itemId, hargaBeli, note })}
              />,
              dealCell(item, locked, act),
              <span key="a" className="row-actions">
                <IconAction
                  label={`Ajukan harga khusus ${item.nama}`}
                  icon={BadgePercent}
                  disabled={locked || pending}
                  title={pending ? "Masih menunggu Leader" : "Ajukan harga khusus"}
                  onClick={() =>
                    open({
                      title: "Ajukan Harga Khusus",
                      subtitle: item.nama,
                      body: { action: "addRequest", itemId: item.itemId },
                      fields: [
                        numberField("hargaDiminta", "Harga khusus ke supplier per satuan", null),
                        { name: "alasan", label: "Alasan", type: "textarea", required: true },
                      ],
                    })
                  }
                />
              </span>,
            ];
          }}
        />
      </Panel>
      <Panel kicker="Menunggu keputusan Leader" title="Pengajuan Harga Khusus">
        <DataTable
          rows={doc.requests}
          rowKey={(r) => r.requestId}
          empty="Belum ada pengajuan."
          head={["Barang", "Diminta", "Alasan", "Status", "Aksi"]}
          row={(r) => [
            doc.items.find((i) => i.itemId === r.itemId)?.nama ?? "-",
            formatRupiah(r.hargaDiminta),
            r.alasan,
            <span key="s">
              <ToneBadge tone={REQUEST_TONES[r.status]}>{REQUEST_LABELS[r.status]}</ToneBadge>
              <span className="cell-note">
                {r.status === "PENDING" && !r.untuk ? "Pengajuan lama: tarik lalu ajukan ulang" : r.catatanKeputusan}
              </span>
            </span>,
            r.status === "PENDING" ? (
              <span key="a" className="row-actions">
                <IconAction label="Tarik pengajuan" icon={Undo2} disabled={busy || doc.status === "BATAL"} onClick={() => void act({ action: "cancelRequest", requestId: r.requestId })} />
              </span>
            ) : (
              "-"
            ),
          ]}
        />
      </Panel>
    </>
  );
}

function CostingTab({ doc, busy, act, open }: TabProps) {
  const locked = busy || doc.status === "DEAL" || doc.status === "BATAL";
  return (
    <Panel
      kicker="Harga jual dikurangi Deal Price dan biaya lain"
      title="Project Costing"
      actions={
        <Button
          disabled={locked}
          onClick={() =>
            open({
              title: "Biaya Lain",
              subtitle: "Kirim, instalasi, operasional",
              body: { action: "setBiayaLain" },
              fields: [
                numberField("biayaLain", "Total biaya lain", doc.biayaLain),
                { name: "note", label: "Alasan perubahan", type: "textarea", required: doc.biayaLain !== 0 },
              ],
            })
          }
        >
          Biaya lain: {formatRupiah(doc.biayaLain)}
        </Button>
      }
    >
      <DataTable
        rows={doc.items}
        rowKey={(i) => i.itemId}
        empty="Belum ada barang."
        head={["Barang", "Harga jual", "Deal Price", "Margin / satuan", "Margin total"]}
        row={(item) => {
          const jual = sellingPrice(item);
          const margin = jual != null && item.supplierDealPrice != null ? (jual - item.supplierDealPrice) * item.qty : null;
          return [
            itemCell(item),
            <span key="j">
              {formatRupiah(jual)}
              <span className="cell-note">{item.hargaKontrak === null ? "Harga SPH" : "Harga kontrak"}</span>
            </span>,
            dealCell(item, locked, act),
            jual == null ? (
              "-"
            ) : (
              <PriceCell
                key="u"
                label={`Margin per satuan ${item.nama}`}
                value={item.supplierDealPrice === null ? null : jual - item.supplierDealPrice}
                disabled={locked}
                validate={(n) => (n < jual ? "" : "Margin harus di bawah harga jual")}
                onSave={(perUnit, note) => act({ action: "setDealPrice", itemId: item.itemId, dealPrice: jual - perUnit, note })}
              />
            ),
            <span key="m" className={margin !== null && margin < 0 ? "negative" : undefined}>{formatRupiah(margin)}</span>,
          ];
        }}
      />
    </Panel>
  );
}

function KontrakTab({ doc, busy, act, open }: TabProps) {
  const locked = busy || doc.status === "BATAL";
  const { belumLengkap } = doc.costing;
  const dealReady = doc.items.length > 0 && belumLengkap === 0;
  const editKontrak = (k?: ProjectDetail["kontraks"][number]) =>
    open({
      title: k ? "Ubah kontrak" : "Tambah kontrak",
      body: { action: "saveKontrak", kontrakId: k?.kontrakId },
      fields: [
        { name: "nomor", label: "Nomor kontrak", value: k?.nomor, required: true },
        { name: "tanggal", label: "Tanggal kontrak", type: "date", value: k?.tanggal },
        ...(doc.sphNumbers.length
          ? [{ name: "sphNumbers", label: "SPH dalam kontrak ini (opsional)", type: "checks" as const, value: (k?.sphNumbers ?? (doc.sphNumbers.length === 1 ? doc.sphNumbers : [])).join("\n"), options: doc.sphNumbers.map((n) => ({ value: n, label: n })) }]
          : []),
        { name: "keterangan", label: "Keterangan", type: "textarea", value: k?.keterangan },
      ],
    });
  return (
    <Panel
      kicker="Komersial"
      title="Kontrak"
      actions={
        <span className="row-actions">
          {doc.status !== "DEAL" && doc.status !== "BATAL" && (
            <Button
              disabled={busy || !dealReady}
              title={dealReady ? undefined : "Isi Deal Price semua barang dahulu"}
              onClick={() =>
                window.confirm("Tandai proyek ini Deal? Deal Price dan biaya lain akan terkunci.") &&
                void act({ action: "setStatus", status: "DEAL" })
              }
            >
              Tandai Deal
            </Button>
          )}
          <button type="button" className="primary-button" disabled={locked} onClick={() => editKontrak()}>
            Tambah kontrak
          </button>
        </span>
      }
    >
      {doc.status === "BATAL" && (
        <p className="section-note">Proyek berstatus Batal. Ubah status ke Negosiasi di tab Deal & Negosiasi untuk mengisi kontrak.</p>
      )}
      <DataTable
        rows={doc.kontraks}
        rowKey={(k) => k.kontrakId}
        noPager
        empty="Belum ada kontrak."
        head={["Nomor kontrak", "Tanggal", "SPH", "Keterangan", "Aksi"]}
        row={(k) => [
          <strong key="n">{k.nomor}</strong>,
          k.tanggal ? fmtDate(k.tanggal) : "-",
          <span key="s">{k.sphNumbers.length ? k.sphNumbers.map((n) => <span key={n} className="cell-note mono">{n}</span>) : "Tanpa SPH"}</span>,
          <span key="k" style={{ whiteSpace: "pre-wrap" }}>{k.keterangan || "-"}</span>,
          <span key="a" className="row-actions">
            <IconAction label={`Ubah kontrak ${k.nomor}`} icon={Pencil} disabled={locked} onClick={() => editKontrak(k)} />
            <IconAction label={`Hapus kontrak ${k.nomor}`} icon={Trash2} disabled={locked} onClick={() => window.confirm(`Hapus kontrak ${k.nomor}?`) && void act({ action: "deleteKontrak", kontrakId: k.kontrakId })} />
          </span>,
        ]}
      />
      <p className="section-note">Isi harga kontrak per barang; setiap perubahan tercatat di riwayat.</p>
      <DataTable
        rows={doc.items}
        rowKey={(i) => i.itemId}
        empty="Belum ada barang."
        head={["Barang", "Harga SPH", "Harga kontrak per satuan"]}
        row={(item) => [
          itemCell(item),
          formatRupiah(item.hargaJual),
          <PriceCell
            key="k"
            label={`Harga kontrak ${item.nama}`}
            value={item.hargaKontrak}
            initial={item.hargaKontrak ?? item.hargaJual}
            disabled={locked}
            onSave={(hargaKontrak, alasan) => act({ action: "setHargaKontrak", itemId: item.itemId, hargaKontrak, alasan })}
          />,
        ]}
      />
    </Panel>
  );
}

function PrTab({ doc, released, busy, act, open }: TabProps) {
  const pr = activePr(doc);
  const rejected = pr ? null : [...doc.prs].reverse().find((p) => p.status === "DITOLAK");
  return (
    <Panel
      kicker="Purchase Requisition"
      title={pr ? pr.prNumber : "Belum ada PR"}
      actions={
        <span className="row-actions">
          {pr ? (
            <>
              <ToneBadge tone={PR_TONES[pr.status]}>{PR_LABELS[pr.status]}</ToneBadge>
              {pr.status === "DRAFT" && (
                <button type="button" className="primary-button" disabled={busy} onClick={() => window.confirm(`Ajukan ${pr.prNumber} untuk persetujuan?`) && void act({ action: "submitPr" })}>Ajukan PR</button>
              )}
              {pr.status !== "DISETUJUI" && (
                <Button disabled={busy} onClick={() => window.confirm(`Batalkan ${pr.prNumber}?`) && void act({ action: "cancelPr" })}>Batalkan PR</Button>
              )}
            </>
          ) : (
            <button
              type="button"
              className="primary-button"
              disabled={busy || !released || doc.status === "BATAL" || doc.items.length === 0}
              onClick={() =>
                open({
                  title: "Buat PR",
                  subtitle: doc.code,
                  body: { action: "createPr" },
                  fields: [
                    { name: "alasan", label: "Alasan pembelian", type: "textarea", required: true },
                    { name: "tanggalKebutuhan", label: "Tanggal kebutuhan", type: "date", required: true },
                    { name: "lokasiKirim", label: "Lokasi kirim", required: true },
                  ],
                })
              }
            >
              Buat PR
            </button>
          )}
        </span>
      }
    >
      <p className="section-note">
        {!released && "PR belum bisa dibuat: SPH belum disetujui Leader. "}
        PR memuat semua barang SPH (Partial Release belum didukung) dan disetujui oleh Leader.
      </p>
      {rejected && (
        <p className="section-note negative">
          {rejected.prNumber} ditolak {rejected.decidedBy}: {rejected.catatanKeputusan}
        </p>
      )}
      {pr && (
        <p className="section-note">
          Alasan: {pr.alasan || "-"} · Dibutuhkan: {fmtDate(pr.tanggalKebutuhan)} · Kirim ke: {pr.lokasiKirim || "-"}
        </p>
      )}
      <DataTable
        rows={pr?.items ?? []}
        rowKey={(i) => i.itemId}
        empty={doc.sphNumbers.length ? "PR belum dibuat." : "PR hanya bisa dibuat dari SPH Released."}
        head={["Barang", "Jumlah", "Supplier referensi", "Estimasi HPP"]}
        row={(i) => [i.nama, `${i.qty.toLocaleString("id-ID")} ${i.satuan}`, i.supplierName ?? "-", formatRupiah(i.estimasiHpp)]}
      />
    </Panel>
  );
}

export default function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = use(params);
  const { tab: initialTab } = use(searchParams);
  const { user } = useSession();
  const allowed = !!user && canOpen(user.role);

  const [doc, setDoc] = useState<ProjectDetail | null>(null);
  const [config, setConfig] = useState<Config>({ minMarginPct: null });
  const [sph, setSph] = useState<{ sources: Source[]; released: boolean; addable: string[] }>({ sources: [], released: false, addable: [] });
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [nonce, setNonce] = useState(0);
  const [tab, setTab] = useState<Tab>(TABS[initialTab as keyof typeof TABS] ?? TABS.referensi);

  useEffect(() => {
    if (!allowed) return;
    api<{ data: ProjectDetail; config: Config; sources: Source[]; released: boolean; addable: string[] }>(`/api/mpms/${id}`)
      .then((json) => {
        setDoc(json.data);
        setConfig(json.config);
        setSph({ sources: json.sources, released: json.released, addable: json.addable });
        setLoadError("");
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [allowed, id, nonce]);

  const act: Act = async (body) => {
    setBusy(true);
    setActionError("");
    try {
      const json = await api<{ data: ProjectDetail }>(`/api/mpms/${id}`, send("PATCH", body));
      setDoc(json.data);
      setForm(null);
      // Daftar SPH hanya datang dari GET.
      if (body.action === "addSph") setNonce((n) => n + 1);
      return true;
    } catch (e) {
      setActionError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const open = (next: Form) => {
    setActionError("");
    setForm(next);
  };

  const costing = doc?.costing;
  const props = doc ? { doc, released: sph.released, busy, act, open } : null;

  return (
    <AsyncState loading={!doc && !loadError} error={doc ? "" : loadError} onRetry={() => setNonce((n) => n + 1)}>
      {doc && costing && props ? (
        <>
          <Panel
            kicker={doc.code}
            title={doc.judul}
            actions={<span className="row-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => open({ title: "Ubah nama proyek", body: { action: "setNama" }, fields: [{ name: "nama", label: "Nama proyek", value: doc.judul, required: true }] })}>Ubah nama</button><StatusBadge status={doc.status} /><Link className="text-button" href="/mpms/sph">SPH Released</Link></span>}
          >
            <p className="section-note">
              {doc.instansi ? `${doc.instansi} · ` : ""}{doc.sphNumbers.length} SPH · diperbarui {fmtDateTime(doc.updatedAt)} oleh {doc.updated_by}
            </p>
            {sph.sources.map((source) => (
              <div className="panel-body mpms-source" key={source.number}>
                <strong className="mono">{source.number}</strong>
                <dl className="kv-grid">
                  {[
                    ["Request sumber", source.requestId],
                    ["Requestor", source.requestor],
                    ["Pemohon", source.pemohon],
                    ["Lokasi", source.lokasi],
                    ["Tanggal masuk", fmtDate(source.tanggalSubmit)],
                    ["Deadline usulan", fmtDate(source.deadlineUsulan)],
                    ["SPH terbit", fmtDate(source.sphIssuedAt)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value || "-"}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
            {sph.addable.length > 0 && doc.status !== "DEAL" && doc.status !== "BATAL" && (
              <div className="panel-body">
                <button type="button" className="secondary-button" disabled={busy} onClick={() => open({ title: "Tambah SPH", subtitle: "Barang dari SPH ini ditambahkan ke proyek", body: { action: "addSph" }, fields: [{ name: "sphNumber", label: "Nomor SPH", type: "select", options: sph.addable.map((n) => ({ value: n, label: n })), required: true }] })}>
                  Tambah SPH
                </button>
              </div>
            )}
          </Panel>
          <div className="mpms-money">
            <StatGrid
              label="Ringkasan proyek"
              items={[
                { label: "Harga SPH", value: formatRupiah(costing.totalSph), hint: "Sesuai dokumen", tone: "navy" },
                { label: "Deal Price", value: formatRupiah(costing.totalDeal), hint: "Ke supplier", tone: "indigo" },
                { label: "Biaya lain", value: formatRupiah(costing.biayaLain), hint: "Kirim, instalasi, operasional", tone: "slate" },
                { label: "Margin", value: formatRupiah(costing.margin), hint: `${costing.belumLengkap} barang belum lengkap`, tone: costing.margin < 0 ? "red" : "green" },
                {
                  label: "Margin %",
                  value: percent(costing.marginPct),
                  hint: isLowMargin(costing.marginPct, config.minMarginPct) ? "Di bawah batas" : config.minMarginPct === null ? "Batas belum diatur" : `Batas ${config.minMarginPct}%`,
                  tone: isLowMargin(costing.marginPct, config.minMarginPct) ? "red" : "green",
                },
                { label: "Barang", value: doc.items.length, hint: "Dari SPH", tone: "amber" },
              ]}
            />
          </div>
          {actionError && !form && <ErrorBox message={actionError} />}
          <div className="mpms-detail-tabs">
            <Tabs tabs={Object.values(TABS)} value={tab} onChange={setTab} />
          </div>
          {tab === TABS.referensi && <ReferensiTab {...props} />}
          {tab === TABS.deal && <DealTab {...props} />}
          {tab === TABS.costing && <CostingTab {...props} />}
          {tab === TABS.kontrak && <KontrakTab {...props} />}
          {tab === TABS.pr && <PrTab {...props} />}
          {tab === TABS.dokumen && <DokumenTab doc={doc} onChange={setDoc} />}
          {tab === TABS.riwayat && (
            <Panel title="Riwayat Proyek">
              <ActivityTable rows={[...doc.history].reverse().map((h) => ({ ...h, procurementId: doc._id, code: doc.code }))} />
            </Panel>
          )}
          {form && <FormModal form={form} busy={busy} error={actionError} onClose={() => setForm(null)} onSubmit={act} />}
        </>
      ) : null}
    </AsyncState>
  );
}
