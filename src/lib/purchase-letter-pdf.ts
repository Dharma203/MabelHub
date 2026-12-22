/** Menyusun PDF RFQ dan PO (A4, satuan mm). Dipanggil di browser. */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import { formatRupiah } from "@/lib/format-rupiah";
import { pdfText } from "@/lib/pdf-text";
import { letterTotal, type PurchaseLetter } from "@/lib/purchase-letter";
import { QUOTATION_CITY, QUOTATION_COMPANIES, formatLetterDate } from "@/lib/quotation";
import type { PdfImage } from "@/lib/quotation-pdf";

const MARGIN = 14;
const WIDTH = 210 - MARGIN * 2;
const BOTTOM = 282;

export function buildPurchaseLetterPdf(letter: Omit<PurchaseLetter, "createdAt"> & { createdAt: string | Date }, kop: PdfImage) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const isPo = letter.type === "PO";
  const companyName = QUOTATION_COMPANIES.find((c) => c.key === letter.company)?.name ?? letter.company;

  const kopHeight = (kop.height / kop.width) * WIDTH;
  doc.addImage(kop.dataUrl, "PNG", MARGIN, 8, WIDTH, kopHeight);
  let y = 8 + kopHeight + 8;

  const write = (value: string, { bold = false, gap = 5, x = MARGIN } = {}) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(10);
    const lines: string[] = doc.splitTextToSize(pdfText(value), WIDTH - (x - MARGIN));
    if (y + lines.length * 4.5 > BOTTOM) {
      doc.addPage();
      y = MARGIN + 6;
    }
    doc.text(lines, x, y);
    y += lines.length * 4.5 + gap - 4.5;
  };

  write(`${QUOTATION_CITY}, ${formatLetterDate(new Date(letter.createdAt))}`, { gap: 7 });
  write(`Nomor   : ${letter.number}`);
  write(`Perihal : ${isPo ? "Purchase Order (Surat Pesanan)" : "Permintaan Penawaran Harga (RFQ)"}`, { gap: 8 });
  write("Kepada Yth.");
  write(letter.vendor.name, { bold: true });
  if (letter.vendor.address) write(letter.vendor.address);
  const contact = [letter.vendor.pic && `u.p. ${letter.vendor.pic}`, letter.vendor.phone].filter(Boolean).join(" - ");
  if (contact) write(contact);
  y += 4;
  write("Dengan hormat,", { gap: 6 });
  write(
    isPo
      ? "Dengan ini kami memesan barang berikut kepada perusahaan Bapak/Ibu:"
      : "Kami mohon penawaran harga untuk barang berikut:",
    { gap: 3 },
  );

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN },
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 2.5, textColor: 20 },
    headStyles: { fillColor: [56, 152, 208], textColor: 255 },
    head: [["No", "Nama Barang / Spesifikasi", "Qty", "Satuan", "Harga Satuan", "Jumlah"]],
    // Kolom harga RFQ sengaja kosong untuk diisi vendor.
    body: letter.items.map((item, index) => [
      index + 1,
      pdfText([item.nama, item.spesifikasi].filter(Boolean).join("\n")),
      item.qty.toLocaleString("id-ID"),
      pdfText(item.satuan),
      isPo ? formatRupiah(item.harga) : "",
      isPo ? formatRupiah(item.qty * (item.harga ?? 0)) : "",
    ]),
    foot: isPo ? [[{ content: "Total", colSpan: 5, styles: { halign: "right" } }, formatRupiah(letterTotal(letter))]] : undefined,
    showFoot: "lastPage",
    footStyles: { fillColor: [240, 244, 248], textColor: 20 },
    columnStyles: { 0: { cellWidth: 10 }, 2: { cellWidth: 14 }, 3: { cellWidth: 18 }, 4: { cellWidth: 30 }, 5: { cellWidth: 32 } },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  write(`${isPo ? "Barang diterima paling lambat" : "Mohon penawaran dikirim paling lambat"}: ${formatLetterDate(new Date(`${letter.dueDate}T00:00:00+07:00`))}`);
  write(`Alamat pengiriman: ${letter.deliveryAddress}`, { gap: 7 });
  if (letter.terms.length) {
    write("Syarat dan ketentuan:", { bold: true });
    letter.terms.forEach((term, index) => write(`${index + 1}. ${term}`, { x: MARGIN + 2 }));
    y += 3;
  }
  write("Demikian kami sampaikan. Terima kasih atas kerja samanya.", { gap: 10 });

  // Blok tanda tangan tidak boleh terpotong antarhalaman.
  if (y + 36 > BOTTOM) {
    doc.addPage();
    y = MARGIN + 6;
  }
  write("Hormat kami,");
  write(companyName, { bold: true, gap: 26 });
  write(letter.signerName, { bold: true });
  write("Admin Purchasing");
  return doc;
}
