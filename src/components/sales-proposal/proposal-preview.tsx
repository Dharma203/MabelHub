"use client";

import { useEffect, useState } from "react";
import { Download, Loader2, X } from "lucide-react";
import { Dialog } from "radix-ui";

import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/components/ui/error-notice";
import { loadPdfFonts } from "@/lib/load-pdf-fonts";
import { loadPdfImage } from "@/lib/load-pdf-image";
import { QUOTATION_COMPANIES, quotationFileName, signerFor } from "@/lib/quotation";
import type { LetterLine } from "@/lib/quotation-pdf";
import {
  attachmentPdfUrl,
  proposalTotal,
  toQuotationLine,
  type ProposalItem,
  type SalesProposal,
} from "@/lib/sales-proposal";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; url: string; fileName: string; signed: boolean };

export async function buildPdf(requestId: string, proposal: SalesProposal) {
  const company = QUOTATION_COMPANIES.find((c) => c.key === proposal.perusahaan);
  if (!company) throw new Error("Perusahaan penerbit tidak dikenal");

  const optional = (path: string | undefined) => (path ? loadPdfImage(encodeURI(path)) : null);
  // Pustaka PDF dimuat saat dipakai saja agar halaman tetap ringan.
  const [{ buildQuotationPdf }, fonts, kop, signature, footer, watermark] = await Promise.all([
    import("@/lib/quotation-pdf"),
    loadPdfFonts(),
    loadPdfImage(encodeURI(company.kopPath)),
    loadPdfImage(`/api/e-procurement/quotation-signatures/${company.key}?userId=${proposal.sales.userId}`),
    optional(company.footerPath),
    optional(company.watermarkPath),
  ]);
  if (!kop) throw new Error(`Kop surat ${company.name} tidak ditemukan`);

  const toLine = async (item: ProposalItem): Promise<LetterLine> => {
    const images = await Promise.all(
      item.lampiran.map(async ({ url, caption }) => {
        const image = await loadPdfImage(attachmentPdfUrl(url));
        return image ? { ...image, caption } : null;
      }),
    );
    return { ...toQuotationLine(item, proposal), images: images.filter((i) => i !== null) };
  };
  const linesFor = (opsi: ProposalItem["opsi"]) =>
    Promise.all(proposal.items.filter((i) => i.opsi === opsi).map(toLine));

  const fileName = quotationFileName(proposal.pemohon, proposal.noSurat);
  const pdf = buildQuotationPdf({
    title: fileName.replace(/\.pdf$/, ""),
    companyName: company.name,
    number: proposal.noSurat,
    issuedAt: new Date(`${proposal.tanggalSurat}T12:00:00+07:00`),
    requestId,
    pemohon: proposal.pemohon,
    lokasi: proposal.lokasi,
    signer: signerFor(company, proposal.sales.fullName, proposal.sales.role),
    lines: await linesFor("utama"),
    alternativeLines: await linesFor("alternatif"),
    total: proposalTotal(proposal.items),
    showTotal: proposal.showTotal,
    terms: proposal.terms,
    closing: company.closing,
    tableColor: company.tableColor,
    images: { inline: proposal.lokasiGambar === "inline", columns: proposal.kolomLampiran },
    fonts,
    kop,
    signature,
    footer,
    watermark,
  });
  const blob = pdf.output("blob");
  return { blob, url: URL.createObjectURL(blob), fileName, signed: signature !== null };
}

/** Unduh PDF usulan tersimpan tanpa membuka preview. */
export async function downloadProposalPdf(requestId: string, proposal: SalesProposal) {
  const { url, fileName } = await buildPdf(requestId, proposal);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Kirim PDF usulan tersimpan lewat email ke Sales dan Leader Sales; hasilnya kalimat untuk toast, tidak pernah melempar. */
export async function emailProposalPdf(requestId: string, proposal: SalesProposal): Promise<{ ok: boolean; message: string }> {
  try {
    const { blob, url, fileName } = await buildPdf(requestId, proposal);
    URL.revokeObjectURL(url);
    const form = new FormData();
    form.append("file", blob, fileName);
    const res = await fetch(`/api/e-procurement/proposals/${encodeURIComponent(requestId)}/email`, { method: "POST", body: form });
    const json = (await res.json().catch(() => ({}))) as { data?: { sent: number; total: number; skipped?: string }; error?: string };
    if (!res.ok || !json.data) return { ok: false, message: json.error ?? "Gagal mengirim email" };
    const { sent, total, skipped } = json.data;
    if (skipped) return { ok: false, message: skipped };
    return sent === total ? { ok: true, message: `Email terkirim ke ${sent} penerima.` } : { ok: false, message: `hanya ${sent} dari ${total} penerima` };
  } catch {
    return { ok: false, message: "gagal menyusun atau mengirim PDF" };
  }
}

/** Preview PDF usulan yang sudah tersimpan. Dipasang hanya saat dibuka. */
export function ProposalPreview({
  requestId,
  proposal,
  onClose,
}: {
  requestId: string;
  proposal: SalesProposal;
  onClose: () => void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let url = "";
    buildPdf(requestId, proposal)
      .then((pdf) => {
        url = pdf.url;
        if (cancelled) URL.revokeObjectURL(url);
        else setState({ status: "ready", ...pdf });
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: "error", message: e instanceof Error ? e.message : "Gagal membuat PDF" });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [requestId, proposal, attempt]);

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-black/60" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[70] flex h-[92dvh] w-[min(96vw,960px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg bg-white shadow-xl">
          <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
            <div>
              <Dialog.Title className="text-base font-semibold">Surat Penawaran Harga</Dialog.Title>
              <Dialog.Description className="text-xs text-muted-foreground">
                {proposal.noSurat} · {requestId}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Tutup preview"
              className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>

          {state.status === "error" ? (
            <div className="p-4">
              <ErrorNotice
                message={state.message}
                onRetry={() => {
                  setState({ status: "loading" });
                  setAttempt((a) => a + 1);
                }}
              />
            </div>
          ) : state.status === "loading" ? (
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Menyusun PDF" />
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <p className="text-xs text-muted-foreground">
                  {state.signed ? "" : "Gambar tanda tangan belum tersedia"}
                </p>
                <Button asChild>
                  <a href={state.url} download={state.fileName}>
                    <Download className="size-4" aria-hidden />
                    Download PDF
                  </a>
                </Button>
              </div>
              <iframe
                src={`${state.url}#toolbar=0&view=FitH`}
                title="Preview surat penawaran"
                className="min-h-0 w-full flex-1 border-t border-border bg-muted"
              />
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
