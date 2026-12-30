"use client";

import { useEffect, useState } from "react";
import { Download, Loader2, X } from "lucide-react";
import { Dialog, Tabs } from "radix-ui";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { isIssuable, quotationFileName, requestSalesOf, signerFor, type QuotationGroup } from "@/lib/quotation";
import { loadPdfImage } from "@/lib/load-pdf-image";

type QuotationRequest = {
  requestId: string;
  requestor?: string;
  createdBy?: { role?: string; userId?: string; fullName?: string };
  assignedTo?: { role?: string; userId?: string; fullName?: string };
  pemohon?: string;
  lokasi?: string;
};

type Letter = { url: string; fileName: string; number: string; signed: boolean };

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; letters: Record<string, Letter> };

type Issued = { key: string; number: string; issuedAt: string };

async function buildLetters(
  request: QuotationRequest,
  groups: QuotationGroup[],
): Promise<Record<string, Letter>> {
  const ready = groups.filter(isIssuable);
  if (ready.length === 0) return {};

  // Pustaka PDF dimuat saat dipakai saja agar halaman detail tetap ringan.
  const { buildQuotationPdf } = await import("@/lib/quotation-pdf");
  const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(request.requestId)}/quotations`, {
    method: "POST",
  });
  const json = (await res.json().catch(() => ({}))) as { data?: Issued[]; error?: string };
  if (!res.ok) throw new Error(json.error ?? "Gagal menerbitkan nomor surat");

  const letters: Record<string, Letter> = {};
  for (const group of ready) {
    const { company } = group;
    const sales = requestSalesOf(request);
    const issued = json.data?.find((d) => d.key === company.key);
    if (!issued) throw new Error(`Nomor surat ${company.name} tidak diterima. Coba lagi.`);

    const [kop, signature] = await Promise.all([
      loadPdfImage(encodeURI(company.kopPath)),
      loadPdfImage(`/api/e-procurement/quotation-signatures/${company.key}?userId=${sales.userId}`),
    ]);
    if (!kop) throw new Error(`Kop surat ${company.name} tidak ditemukan`);

    const fileName = quotationFileName(
      request.pemohon ?? "",
      request.requestId,
      groups.length > 1 ? company.name : undefined,
    );
    const pdf = buildQuotationPdf({
      title: fileName.replace(/\.pdf$/, ""),
      companyName: company.name,
      number: issued.number,
      issuedAt: new Date(issued.issuedAt),
      requestId: request.requestId,
      pemohon: request.pemohon ?? "",
      lokasi: request.lokasi ?? "",
      signer: signerFor(company, sales.name, sales.role),
      lines: group.lines,
      total: group.total,
      tableColor: company.tableColor,
      kop,
      signature,
    });
    letters[group.key] = {
      url: URL.createObjectURL(pdf.output("blob")),
      fileName,
      number: issued.number,
      signed: signature !== null,
    };
  }
  return letters;
}

/** Preview surat penawaran, satu tab per penyedia. Dipasang hanya saat dibuka. */
export function QuotationDialog({
  request,
  groups,
  onClose,
}: {
  request: QuotationRequest;
  groups: QuotationGroup[];
  onClose: () => void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState(groups[0]?.key ?? "");

  useEffect(() => {
    let cancelled = false;
    let urls: string[] = [];

    buildLetters(request, groups)
      .then((letters) => {
        urls = Object.values(letters).map((l) => l.url);
        if (cancelled) urls.forEach((url) => URL.revokeObjectURL(url));
        else setState({ status: "ready", letters });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setState({ status: "error", message: e instanceof Error ? e.message : "Gagal membuat PDF" });
      });

    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [request, groups, attempt]);

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/60" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex h-[92dvh] w-[min(96vw,960px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg bg-white shadow-xl">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <div>
              <Dialog.Title className="text-base font-bold text-slate-900">Surat Penawaran Harga</Dialog.Title>
              <Dialog.Description className="text-xs text-slate-500">
                Satu surat untuk setiap penyedia. Hanya barang berstatus Done yang dimasukkan.
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Tutup preview"
              className="cursor-pointer rounded-md p-1.5 text-slate-500 hover:bg-slate-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>

          <Tabs.Root value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
            <Tabs.List aria-label="Penyedia" className="flex gap-1 overflow-x-auto border-b border-slate-200 px-4">
              {groups.map((group) => (
                <Tabs.Trigger
                  key={group.key}
                  value={group.key}
                  className="cursor-pointer border-b-2 border-transparent px-3 py-2 text-sm whitespace-nowrap text-slate-600 hover:text-slate-900 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none data-[state=active]:border-primary data-[state=active]:font-semibold data-[state=active]:text-primary"
                >
                  {group.label}
                </Tabs.Trigger>
              ))}
            </Tabs.List>

            {groups.map((group) => {
              const letter = state.status === "ready" ? state.letters[group.key] : undefined;
              return (
                <Tabs.Content
                  key={group.key}
                  value={group.key}
                  className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
                >
                  {!group.company ? (
                    <EmptyState
                      title="Kop surat belum tersedia"
                      description={`Belum ada kop surat untuk penyedia "${group.label}".`}
                    />
                  ) : group.incomplete.length > 0 ? (
                    <EmptyState
                      title="Data barang belum lengkap"
                      description={`Isi harga tayang dan jumlah untuk: ${group.incomplete.join(", ")}.`}
                    />
                  ) : state.status === "error" ? (
                    <div className="p-4">
                      <ErrorNotice
                        message={state.message}
                        onRetry={() => {
                          setState({ status: "loading" });
                          setAttempt((a) => a + 1);
                        }}
                      />
                    </div>
                  ) : !letter ? (
                    <div className="flex flex-1 items-center justify-center">
                      <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Menyusun PDF" />
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                        <p className="text-xs text-slate-600">
                          Nomor <span className="font-semibold text-slate-900 tabular-nums">{letter.number}</span>
                          {letter.signed ? null : " · Gambar tanda tangan belum tersedia"}
                        </p>
                        <Button asChild size="sm">
                          <a href={letter.url} download={letter.fileName}>
                            <Download className="size-3.5" aria-hidden />
                            Download PDF
                          </a>
                        </Button>
                      </div>
                      {/* Toolbar bawaan disembunyikan: unduhannya tidak memakai nama file yang benar. */}
                      <iframe
                        src={`${letter.url}#toolbar=0&view=FitH`}
                        title={`Preview surat penawaran ${group.label}`}
                        className="min-h-0 w-full flex-1 border-t border-slate-200 bg-slate-100"
                      />
                    </>
                  )}
                </Tabs.Content>
              );
            })}
          </Tabs.Root>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
