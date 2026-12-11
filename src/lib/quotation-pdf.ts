/** Menyusun PDF Surat Penawaran Harga (A4, satuan mm). Dipanggil di browser. */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import { formatRupiah } from "@/lib/format-rupiah";
import {
  QUOTATION_CITY,
  QUOTATION_TERMS,
  formatLetterDate,
  type QuotationLine,
  type Signer,
} from "@/lib/quotation";

export type PdfImage = { dataUrl: string; width: number; height: number };

export type QuotationLetter = {
  title: string;
  companyName: string;
  number: string;
  issuedAt: Date;
  requestId: string;
  pemohon: string;
  lokasi: string;
  signer: Signer;
  lines: QuotationLine[];
  total: number;
  kop: PdfImage;
  signature: PdfImage | null;
};

type Color = [number, number, number];

const PAGE_WIDTH = 210;
const MARGIN = 12;
const RIGHT = PAGE_WIDTH - MARGIN;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BOTTOM = 282;
const BLUE: Color = [56, 152, 208];
const BLACK: Color = [20, 20, 20];
const GRAY: Color = [95, 100, 110];
const SIGNATURE_HEIGHT = 28;
const SIGNATURE_MAX_WIDTH = 60;

const CELL_PADDING = 3;
const NAME_SIZE = 8.5;
const SPEC_SIZE = 8;
const NAME_LINE = 3.8;
const SPEC_LINE = 3.5;

export function buildQuotationPdf(letter: QuotationLetter): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setProperties({ title: letter.title });
  let y = 0;

  const font = (style: "normal" | "bold", size: number, color: Color = BLACK) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const ensureSpace = (height: number) => {
    if (y + height > BOTTOM) {
      doc.addPage();
      y = 18;
    }
  };

  const kopHeight = (PAGE_WIDTH * letter.kop.height) / letter.kop.width;
  doc.addImage(letter.kop.dataUrl, "PNG", 0, 0, PAGE_WIDTH, kopHeight, undefined, "FAST");
  y = kopHeight + 5;

  font("normal", 10);
  doc.text(`${QUOTATION_CITY}, ${formatLetterDate(letter.issuedAt)}`, RIGHT, y, { align: "right" });
  y += 7;

  for (const [label, value] of [
    ["Nomor", letter.number],
    ["No. Request", letter.requestId],
    ["Perihal", "Penawaran Harga"],
  ]) {
    doc.text(label, MARGIN, y);
    doc.text(":", MARGIN + 23, y);
    doc.text(value, MARGIN + 26, y);
    y += 5;
  }

  y += 3;
  doc.text("Kepada Yth,", MARGIN, y);
  y += 5;
  font("bold", 10);
  const recipient: string[] = doc.splitTextToSize(letter.pemohon || "-", CONTENT_WIDTH);
  doc.text(recipient, MARGIN, y);
  y += recipient.length * 5;
  font("normal", 10);
  if (letter.lokasi) {
    const location: string[] = doc.splitTextToSize(letter.lokasi, CONTENT_WIDTH);
    doc.text(location, MARGIN, y);
    y += location.length * 5;
  }

  y += 4;
  doc.text("Dengan Hormat,", MARGIN, y);
  y += 4.5;
  doc.text("Bersama ini kami sampaikan penawaran harga dengan rincian sebagai berikut:", MARGIN, y);
  y += 6;

  const productWidth = CONTENT_WIDTH - 18 - 22 - 30 - 30;
  const textWidth = productWidth - CELL_PADDING * 2;
  const productText = (line: QuotationLine) => {
    font("bold", NAME_SIZE);
    const name: string[] = doc.splitTextToSize(line.name, textWidth);
    font("normal", SPEC_SIZE);
    const spec: string[] = line.spec ? doc.splitTextToSize(line.spec, textWidth) : [];
    return { name, spec };
  };

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN, top: 18, bottom: 297 - BOTTOM },
    theme: "grid",
    rowPageBreak: "avoid",
    head: [["Produk", "Qty", "Status", "Penawaran", "Subtotal"]],
    body: letter.lines.map((line) => [
      "",
      `${line.qty.toLocaleString("id-ID")} unit`,
      "Ready",
      formatRupiah(line.price),
      formatRupiah(line.subtotal),
    ]),
    styles: {
      font: "helvetica",
      fontSize: NAME_SIZE,
      textColor: BLACK,
      lineColor: [205, 208, 215],
      lineWidth: 0.2,
      cellPadding: CELL_PADDING,
      halign: "center",
      valign: "middle",
    },
    headStyles: { fillColor: BLUE, textColor: 255, fontStyle: "bold", cellPadding: 3.8 },
    columnStyles: {
      0: { cellWidth: productWidth, halign: "left" },
      1: { cellWidth: 18 },
      2: { cellWidth: 22 },
      3: { cellWidth: 30 },
      4: { cellWidth: 30 },
    },
    // Kolom produk digambar sendiri karena nama (tebal) dan spesifikasi (abu) beda gaya.
    didParseCell: (data) => {
      if (data.section !== "body" || data.column.index !== 0) return;
      const { name, spec } = productText(letter.lines[data.row.index]);
      data.cell.styles.minCellHeight =
        CELL_PADDING * 2 + name.length * NAME_LINE + (spec.length ? 2.5 + spec.length * SPEC_LINE : 0);
    },
    didDrawCell: (data) => {
      if (data.section !== "body" || data.column.index !== 0) return;
      const { name, spec } = productText(letter.lines[data.row.index]);
      const x = data.cell.x + CELL_PADDING;
      let top = data.cell.y + CELL_PADDING;
      font("bold", NAME_SIZE);
      doc.text(name, x, top, { baseline: "top", lineHeightFactor: 1.25 });
      top += name.length * NAME_LINE + 2.5;
      font("normal", SPEC_SIZE, GRAY);
      if (spec.length) doc.text(spec, x, top, { baseline: "top", lineHeightFactor: 1.25 });
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  ensureSpace(12);
  font("bold", 11.5, BLUE);
  doc.text(`Total Harga Penawaran Produk Utama: ${formatRupiah(letter.total)}`, RIGHT, y, { align: "right" });
  y += 6;

  ensureSpace(40);
  font("bold", 10.5);
  doc.text("Term & Condition:", MARGIN, y);
  y += 6;
  font("normal", 8.5, [55, 60, 70]);
  const columnWidth = CONTENT_WIDTH / 2;
  for (let i = 0; i < QUOTATION_TERMS.length; i += 2) {
    const cells: string[][] = QUOTATION_TERMS.slice(i, i + 2).map((term) =>
      doc.splitTextToSize(term, columnWidth - 8),
    );
    const height = Math.max(...cells.map((c) => c.length)) * 3.8 + 1.4;
    ensureSpace(height);
    cells.forEach((text, column) => {
      const x = MARGIN + column * columnWidth;
      doc.text("•", x + 1, y);
      doc.text(text, x + 4, y);
    });
    y += height;
  }

  y += 4;
  // Penutup dan tanda tangan tidak boleh terpisah halaman.
  ensureSpace(30 + SIGNATURE_HEIGHT);
  font("normal", 10);
  doc.text("Demikian surat penawaran ini kami sampaikan. Terima kasih atas kerjasamanya.", MARGIN, y);
  y += 12;
  doc.text("Hormat Kami,", MARGIN, y);
  y += 5;
  font("bold", 10);
  doc.text(letter.companyName, MARGIN, y);
  y += 3;
  if (letter.signature) {
    const { dataUrl, width, height } = letter.signature;
    const scale = Math.min(SIGNATURE_HEIGHT / height, SIGNATURE_MAX_WIDTH / width);
    doc.addImage(dataUrl, "PNG", MARGIN, y, width * scale, height * scale, undefined, "FAST");
  }
  y += SIGNATURE_HEIGHT + 5;
  font("bold", 10);
  doc.text(letter.signer.name, MARGIN, y);
  y += 4.8;
  font("normal", 10, GRAY);
  doc.text(letter.signer.title, MARGIN, y);

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    font("normal", 8, GRAY);
    doc.text(`Halaman ${page} dari ${pages}`, RIGHT, 290, { align: "right" });
  }

  return doc;
}
