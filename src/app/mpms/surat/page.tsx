"use client";

import { useCallback, useEffect, useState } from "react";

import { AsyncState, ErrorBox } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
import { ToneBadge } from "@/components/ui/tone-badge";
import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { loadPdfImage } from "@/lib/load-pdf-image";
import { letterTotal, unorderedItems, type ApprovedPr, type LetterType, type LetterVendor, type PurchaseLetter } from "@/lib/purchase-letter";
import { QUOTATION_COMPANIES } from "@/lib/quotation";

import { api, send } from "../shared";
import { PoForm, RfqForm, type Letter } from "./letter-forms";

type Data = { prs: ApprovedPr[]; letters: Letter[]; vendors: LetterVendor[] };

async function downloadLetter(letter: Letter) {
  const company = QUOTATION_COMPANIES.find((c) => c.key === letter.company);
  const kop = company ? await loadPdfImage(company.kopPath) : null;
  if (!kop) throw new Error(`Kop surat ${company?.name ?? letter.company} belum tersedia`);
  // Dimuat saat dibutuhkan agar jsPDF tidak membebani halaman.
  const { buildPurchaseLetterPdf } = await import("@/lib/purchase-letter-pdf");
  buildPurchaseLetterPdf(letter, kop).save(`${letter.number.replace(/\//g, "-")}.pdf`);
}

function Steps({ rfq, done }: { rfq: boolean; done: boolean }) {
  const steps = [
    { label: "PR disetujui Leader", done: true },
    { label: "Kirim RFQ ke vendor", done: rfq },
    { label: "Terbitkan PO", done },
  ];
  const current = steps.findIndex((s) => !s.done);
  return (
    <ol className="letter-steps">
      {steps.map((s, i) => (
        <li key={s.label} className={s.done ? "done" : i === current ? "current" : ""} aria-current={i === current ? "step" : undefined}>
          <span aria-hidden="true">{s.done ? "✓" : i + 1}</span>
          {s.label}
        </li>
      ))}
    </ol>
  );
}

export default function LettersPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState<{ type: LetterType; pr: ApprovedPr } | null>(null);

  const load = useCallback(() => {
    api<Data>("/api/mpms/purchasing")
      .then((json) => {
        setData(json);
        setLoadError("");
      })
      .catch((e: Error) => setLoadError(e.message));
  }, []);
  useEffect(load, [load]);

  const run = (action: Promise<unknown>) => {
    setError("");
    setNotice("");
    action.catch((e: Error) => setError(e.message));
  };
  const cancel = (letter: Letter) => {
    if (!window.confirm(`Batalkan ${letter.number}? Nomornya tidak dipakai ulang.`)) return;
    run(api("/api/mpms/purchasing", send("PATCH", { id: letter._id })).then(load));
  };
  const saved = (numbers: string[]) => {
    setForm(null);
    setNotice(`Surat dibuat: ${numbers.join(", ")}. Klik "Unduh PDF" lalu kirim ke vendor.`);
    load();
  };

  return (
    <AsyncState loading={!data && !loadError} error={data ? "" : loadError} onRetry={load}>
      {data && (
        <>
          {error && <ErrorBox message={error} />}
          {notice && <p className="section-note" role="status">{notice}</p>}
          {data.prs.length === 0 && (
            <Panel kicker="Surat Pembelian" title="Belum ada PR yang disetujui">
              <p className="section-note">RFQ dan PO bisa dibuat setelah Leader menyetujui PR dari Admin Procurement.</p>
            </Panel>
          )}
          {data.prs.map((pr) => {
            const letters = data.letters.filter((l) => l.prNumber === pr.prNumber);
            const hasRfq = letters.some((l) => l.type === "RFQ" && l.status === "AKTIF");
            const remaining = unorderedItems(pr, letters as unknown as PurchaseLetter[]).length;
            return (
              <Panel
                key={pr.prNumber}
                kicker={`${pr.code} · ${pr.instansi || "-"}`}
                title={pr.prNumber}
                actions={
                  <span className="row-actions">
                    <button type="button" className={hasRfq ? "secondary-button" : "primary-button"} onClick={() => setForm({ type: "RFQ", pr })}>Buat RFQ</button>
                    <button type="button" className="primary-button" disabled={!hasRfq || remaining === 0} onClick={() => setForm({ type: "PO", pr })}>Buat PO</button>
                  </span>
                }
              >
                <Steps rfq={hasRfq} done={remaining === 0} />
                <p className="section-note">
                  {!hasRfq
                    ? "Langkah berikutnya: klik Buat RFQ untuk meminta harga ke vendor."
                    : remaining > 0
                      ? `Langkah berikutnya: setelah vendor membalas, klik Buat PO. ${remaining} barang belum dipesan.`
                      : "Selesai: semua barang sudah masuk PO."}
                  {" "}Dibutuhkan {fmtDate(pr.tanggalKebutuhan)} · Kirim ke {pr.lokasiKirim || "-"}
                </p>
                <DataTable
                  rows={letters}
                  rowKey={(l) => l._id}
                  empty="Belum ada surat."
                  head={["Jenis", "Nomor", "Vendor", "Barang", "Nilai", "Status", "Aksi"]}
                  row={(l) => [
                    l.type,
                    <span key="n" className="mono">{l.number}<span className="cell-note">{fmtDate(l.createdAt)} · {l.createdBy}</span></span>,
                    l.vendor.name,
                    l.items.length,
                    l.type === "PO" ? formatRupiah(letterTotal(l)) : "-",
                    <ToneBadge key="s" tone={l.status === "AKTIF" ? "completed" : "cancelled"}>{l.status === "AKTIF" ? "Aktif" : "Batal"}</ToneBadge>,
                    l.status === "AKTIF" ? (
                      <span key="a" className="row-actions">
                        <button type="button" className="link-button" onClick={() => run(downloadLetter(l))}>Unduh PDF</button>
                        <button type="button" className="link-button" onClick={() => cancel(l)}>Batalkan</button>
                      </span>
                    ) : "-",
                  ]}
                />
              </Panel>
            );
          })}
          {form?.type === "RFQ" && <RfqForm pr={form.pr} vendors={data.vendors} onClose={() => setForm(null)} onSaved={saved} />}
          {form?.type === "PO" && (
            <PoForm pr={form.pr} letters={data.letters.filter((l) => l.prNumber === form.pr.prNumber)} onClose={() => setForm(null)} onSaved={saved} />
          )}
        </>
      )}
    </AsyncState>
  );
}
