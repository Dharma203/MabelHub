/** Menyusun PDF Surat Penawaran Harga (A4, satuan mm). Dipanggil di browser. */
import { pdfText, stripInvisible } from "@/lib/pdf-text";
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
  lines: LetterLine[];
  total: number;
  kop: PdfImage;
  signature: PdfImage | null;
  /** Ditampilkan sebagai kelompok terpisah dan tidak ikut total. */
  alternativeLines?: LetterLine[];
  showTotal?: boolean;
  terms?: readonly string[];
  closing?: string;
  tableColor?: [number, number, number];
  footer?: PdfImage | null;
  watermark?: PdfImage | null;
  /** Letak gambar barang; default di halaman lampiran satu kolom. */
  images?: { inline: boolean; columns: 1 | 2 | 3 };
  /** Bila diisi, surat memakai font Carlito dengan tipografi template usulan sales. */
  fonts?: PdfFonts;
};

/** Isi file TTF dalam base64. */
export type PdfFonts = { regular: string; bold: string; italic: string };

export type LetterImage = PdfImage & { caption: string };
export type LetterLine = QuotationLine & { images?: LetterImage[] };

type Color = [number, number, number];
type FontStyle = "normal" | "bold" | "italic";

const PAGE_WIDTH = 210;
const MARGIN = 12;
const RIGHT = PAGE_WIDTH - MARGIN;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BOTTOM = 282;
const BLUE: Color = [56, 152, 208];
const BLACK: Color = [20, 20, 20];
const GRAY: Color = [95, 100, 110];
const NAME_SIZE = 8.5;
const SPEC_SIZE = 8;
const SPEC_LINE = 3.5;
const LINK_BLUE: Color = [37, 99, 235];
const IMAGE_COLUMN = 26;
const IMAGE_MAX_HEIGHT = 220;
const WATERMARK_WIDTH = 50;
const DEFAULT_CLOSING = "Demikian surat penawaran ini kami sampaikan. Terima kasih atas kerjasamanya.";

/** Surat Admin: font bawaan PDF. */
const DEFAULT_STYLE = {
  family: "helvetica",
  introSize: 10,
  totalSize: 11.5,
  termsHeadingSize: 10.5,
  closingSize: 10,
  captionStyle: "normal" as FontStyle,
  cellColor: BLACK,
  specColor: GRAY,
  termsHeadingColor: BLACK,
  termsColor: [55, 60, 70] as Color,
  closingColor: BLACK,
  signerTitleColor: GRAY,
  captionColor: GRAY,
  pageNumberColor: GRAY,
  cellPadding: 3,
  headPadding: 3.8,
  nameLine: 3.8,
  lineHeightFactor: 1.25,
  qtyWidth: 18,
  statusWidth: 22,
  priceWidth: 30,
  signatureHeight: 28,
  signatureMaxWidth: 60,
  // Jarak vertikal antarbagian (mm).
  colonX: 23,
  dateGap: 5,
  introGap: 4,
  tableGap: 6,
  totalGap: 6,
  termsHeadingGap: 6,
  termsIndent: 1,
  termsLine: 3.8,
  termsRowGap: 1.4,
  closingGap: 4,
  greetingGap: 12,
  signatureGap: 3,
  signerGap: 5,
  signerTitleGap: 4.8,
  attachmentTitleY: 14,
};

/** Usulan sales: diukur dari contoh surat di folder docs/. */
const TEMPLATE_STYLE: typeof DEFAULT_STYLE = {
  family: "Carlito",
  introSize: 9.5,
  totalSize: 10.5,
  termsHeadingSize: 10,
  closingSize: 9.5,
  captionStyle: "italic",
  cellColor: [30, 30, 30],
  specColor: [90, 98, 105],
  termsHeadingColor: [40, 40, 40],
  termsColor: [60, 60, 60],
  closingColor: BLACK,
  signerTitleColor: [100, 116, 139],
  captionColor: [80, 80, 80],
  pageNumberColor: [120, 120, 120],
  cellPadding: 3.2,
  headPadding: 3.2,
  nameLine: 4,
  lineHeightFactor: 1.15,
  qtyWidth: 18,
  statusWidth: 24,
  priceWidth: 26,
  signatureHeight: 27,
  signatureMaxWidth: 60,
  colonX: 22,
  dateGap: 4,
  introGap: 3.5,
  tableGap: 8.5,
  totalGap: 2,
  termsHeadingGap: 5.1,
  termsIndent: 0.5,
  termsLine: 3.5,
  termsRowGap: 0.9,
  closingGap: 5,
  greetingGap: 12.5,
  signatureGap: 5,
  signerGap: 3,
  signerTitleGap: 4.5,
  attachmentTitleY: 12,
};


const imageFormat = (dataUrl: string) =>
  dataUrl.startsWith("data:image/png") ? "PNG" : dataUrl.startsWith("data:image/webp") ? "WEBP" : "JPEG";

export { pdfText };

export function buildQuotationPdf(letter: QuotationLetter): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setProperties({ title: letter.title });
  const style = letter.fonts ? TEMPLATE_STYLE : DEFAULT_STYLE;
  if (letter.fonts) {
    for (const [fontStyle, data] of [
      ["normal", letter.fonts.regular],
      ["bold", letter.fonts.bold],
      ["italic", letter.fonts.italic],
    ]) {
      doc.addFileToVFS(`Carlito-${fontStyle}.ttf`, data);
      doc.addFont(`Carlito-${fontStyle}.ttf`, "Carlito", fontStyle);
    }
  }
  // Carlito memuat simbol datasheet, jadi tidak perlu diganti teks.
  const clean = letter.fonts ? stripInvisible : pdfText;
  let y = 0;
  const footerHeight = letter.footer ? (PAGE_WIDTH * letter.footer.height) / letter.footer.width : 0;
  const bottom = Math.min(BOTTOM, 297 - footerHeight - 6);
  const addImage = (image: PdfImage, x: number, top: number, width: number, height: number) =>
    doc.addImage(image.dataUrl, imageFormat(image.dataUrl), x, top, width, height, undefined, "FAST");

  const font = (fontStyle: FontStyle, size: number, color: Color = BLACK) => {
    doc.setFont(style.family, fontStyle);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const ensureSpace = (height: number) => {
    if (y + height > bottom) {
      doc.addPage();
      y = 18;
    }
  };

  const drawBackground = () => {
    if (letter.watermark) {
      const height = (WATERMARK_WIDTH * letter.watermark.height) / letter.watermark.width;
      addImage(letter.watermark, (PAGE_WIDTH - WATERMARK_WIDTH) / 2, (297 - height) / 2, WATERMARK_WIDTH, height);
    }
    if (letter.footer) addImage(letter.footer, 0, 297 - footerHeight, PAGE_WIDTH, footerHeight);
  };
  // Latar harus digambar sebelum isi, termasuk pada halaman yang ditambahkan autoTable.
  const addPage = doc.addPage.bind(doc);
  doc.addPage = (...args: Parameters<typeof addPage>) => {
    addPage(...args);
    drawBackground();
    return doc;
  };
  drawBackground();

  const kopHeight = (PAGE_WIDTH * letter.kop.height) / letter.kop.width;
  addImage(letter.kop, 0, 0, PAGE_WIDTH, kopHeight);
  y = kopHeight + style.dateGap;

  font("normal", 10);
  doc.text(`${QUOTATION_CITY}, ${formatLetterDate(letter.issuedAt)}`, RIGHT, y, { align: "right" });
  y += 7;

  for (const [label, value] of [
    ["Nomor", letter.number],
    ["No. Request", letter.requestId],
    ["Perihal", "Penawaran Harga"],
  ]) {
    doc.text(label, MARGIN, y);
    doc.text(":", MARGIN + style.colonX, y);
    doc.text(value, MARGIN + style.colonX + 3, y);
    y += 5;
  }

  y += 3;
  doc.text("Kepada Yth,", MARGIN, y);
  y += 5;
  font("bold", 10);
  const recipient: string[] = doc.splitTextToSize(clean(letter.pemohon) || "-", CONTENT_WIDTH);
  doc.text(recipient, MARGIN, y);
  y += recipient.length * 5;
  font("normal", 10);
  if (letter.lokasi) {
    const location: string[] = doc.splitTextToSize(clean(letter.lokasi), CONTENT_WIDTH);
    doc.text(location, MARGIN, y);
    y += location.length * 5;
  }

  y += style.introGap;
  font("normal", style.introSize);
  doc.text("Dengan Hormat,", MARGIN, y);
  y += 4.5;
  doc.text("Bersama ini kami sampaikan penawaran harga dengan rincian sebagai berikut:", MARGIN, y);
  y += style.tableGap;

  const alternatives = letter.alternativeLines ?? [];
  const inlineImages =
    letter.images?.inline === true && [...letter.lines, ...alternatives].some((l) => l.images?.length);
  const productWidth =
    CONTENT_WIDTH - style.qtyWidth - style.statusWidth - style.priceWidth * 2 - (inlineImages ? IMAGE_COLUMN : 0);
  const textWidth = productWidth - style.cellPadding * 2;

  /** Isi kolom produk: nama, lalu keterangan opsional dengan gaya masing-masing. */
  const productBlocks = (line: LetterLine) => {
    const block = (
      text: string,
      fontStyle: "normal" | "bold",
      size: number,
      color: Color,
      lineHeight: number,
      gap: number,
      url?: string,
    ) => {
      font(fontStyle, size, color);
      const lines: string[] = doc.splitTextToSize(clean(text), textWidth);
      return { lines, fontStyle, size, color, lineHeight, gap, url };
    };
    const blocks = [
      block(line.name, "bold", NAME_SIZE, BLACK, style.nameLine, 0),
      ...(line.spec ? [block(line.spec, "normal", SPEC_SIZE, style.specColor, SPEC_LINE, 2.5)] : []),
      ...(line.tkdn ? [block(`TKDN+BMP: ${line.tkdn}`, "normal", 7.5, LINK_BLUE, SPEC_LINE, 2)] : []),
      ...(line.link ? [block(`Link Tayang: ${line.link}`, "normal", 7.5, LINK_BLUE, SPEC_LINE, 2, line.link)] : []),
      ...(line.listPrice
        ? [block(`Harga Tayang: ${formatRupiah(line.listPrice)}`, "bold", NAME_SIZE, BLACK, style.nameLine, 2)]
        : []),
    ];
    return blocks;
  };

  const inlineImageSize = (line: LetterLine) => {
    const image = line.images?.[0];
    if (!image) return null;
    const width = IMAGE_COLUMN - style.cellPadding * 2;
    return { image, width, height: (width * image.height) / image.width };
  };

  // Tinggi baris 1 mm: 1 mm = 72/25.4 pt, dibagi faktor tinggi baris bawaan autoTable (1.15).
  const SLOT_FONT_SIZE = 72 / 25.4 / 1.15;
  const drawTable = (lines: LetterLine[]) => {
    const consumed = new Map<number, number>();
    const imageDrawn = new Set<number>();
    const rowIndex = (raw: unknown) => Number((raw as unknown[])[0]);
    const head = ["Produk", "Qty", "Status", ...(inlineImages ? ["Gambar"] : []), "Penawaran", "Subtotal"];
    const widths = [
      productWidth,
      style.qtyWidth,
      style.statusWidth,
      ...(inlineImages ? [IMAGE_COLUMN] : []),
      style.priceWidth,
      style.priceWidth,
    ];
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN, right: MARGIN, top: 18, bottom: 297 - bottom },
      theme: "grid",
      // Satu produk tidak dipotong antar halaman; hanya baris yang lebih tinggi dari halaman yang tetap dipecah.
      rowPageBreak: "avoid",
      head: [head],
      body: lines.map((line, index) => [
        String(index),
        `${line.qty.toLocaleString("id-ID")} ${line.unit || "unit"}`,
        line.status || "Ready",
        ...(inlineImages ? [""] : []),
        formatRupiah(line.price),
        formatRupiah(line.subtotal),
      ]),
      styles: {
        font: style.family,
        fontSize: NAME_SIZE,
        textColor: style.cellColor,
        lineColor: [205, 208, 215],
        lineWidth: 0.2,
        cellPadding: style.cellPadding,
        halign: "center",
        valign: "middle",
        ...(letter.watermark ? { fillColor: false as const } : {}),
      },
      headStyles: { fillColor: letter.tableColor ?? BLUE, textColor: 255, fontStyle: "bold", cellPadding: style.headPadding },
      columnStyles: Object.fromEntries(
        widths.map((cellWidth, i) => [i, { cellWidth, ...(i === 0 ? { halign: "left" as const } : {}) }]),
      ),
      // Kolom produk digambar sendiri karena tiap bagiannya beda gaya. Selnya diisi baris kosong setinggi
      // 1 mm per baris supaya autoTable bisa memecah satu baris produk ke halaman berikutnya.
      didParseCell: (data) => {
        if (data.section !== "body" || data.column.index !== 0) return;
        const line = lines[rowIndex(data.row.raw)];
        if (!line) return;
        const textHeight = productBlocks(line).reduce((sum, b) => sum + b.gap + b.lines.length * b.lineHeight, 0);
        const imageHeight = inlineImages ? (inlineImageSize(line)?.height ?? 0) : 0;
        data.cell.styles.fontSize = SLOT_FONT_SIZE;
        data.cell.text = Array.from({ length: Math.max(1, Math.ceil(Math.max(textHeight, imageHeight))) }, () => " ");
      },
      didDrawCell: (data) => {
        if (data.section !== "body") return;
        const index = rowIndex(data.row.raw);
        const line = lines[index];
        if (!line) return;
        if (inlineImages && data.column.index === 3) {
          const size = inlineImageSize(line);
          if (size && !imageDrawn.has(index) && size.height + style.cellPadding * 2 <= data.cell.height + 0.01) {
            imageDrawn.add(index);
            addImage(
              size.image,
              data.cell.x + style.cellPadding,
              data.cell.y + (data.cell.height - size.height) / 2,
              size.width,
              size.height,
            );
          }
          return;
        }
        if (data.column.index !== 0) return;
        const x = data.cell.x + style.cellPadding;
        const windowStart = consumed.get(index) ?? 0;
        const windowEnd = windowStart + data.cell.text.length;
        consumed.set(index, windowEnd);
        let offset = 0;
        for (const b of productBlocks(line)) {
          offset += b.gap;
          font(b.fontStyle, b.size, b.color);
          b.lines.forEach((text, i) => {
            const top = offset + i * b.lineHeight;
            if (top < windowStart - 0.01 || top + b.lineHeight > windowEnd + 0.01) return;
            const drawY = data.cell.y + style.cellPadding + top - windowStart;
            doc.text(text, x, drawY, { baseline: "top" });
            if (b.url && /^https?:\/\//i.test(b.url)) doc.link(x, drawY, textWidth, b.lineHeight, { url: b.url });
          });
          offset += b.lines.length * b.lineHeight;
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  };

  const groups = [
    { label: "Penawaran Produk Utama", lines: letter.lines },
    { label: "Penawaran Produk Alternatif", lines: alternatives },
  ].filter((g) => g.lines.length > 0);
  for (const group of groups) {
    if (alternatives.length > 0) {
      // Judul kelompok tidak boleh tertinggal di bawah halaman tanpa tabelnya.
      ensureSpace(35);
      font("bold", 10);
      doc.text(group.label, MARGIN, y);
      y += 3;
    }
    drawTable(group.lines);
  }

  if (letter.showTotal !== false && letter.lines.length > 0) {
    ensureSpace(12);
    font("bold", style.totalSize, BLUE);
    doc.text(`Total Harga Penawaran Produk Utama: ${formatRupiah(letter.total)}`, RIGHT, y, { align: "right" });
    y += style.totalGap;
  }

  const terms = letter.terms ?? QUOTATION_TERMS;
  if (terms.length > 0) {
    ensureSpace(40);
    font("bold", style.termsHeadingSize, style.termsHeadingColor);
    doc.text("Term & Condition:", MARGIN, y);
    y += style.termsHeadingGap;
    font("normal", 8.5, style.termsColor);
    const columnWidth = CONTENT_WIDTH / 2;
    // Tiap kolom mengalir sendiri: butir yang membungkus di satu kolom tidak mendorong kolom lainnya.
    // shortcut: seluruh blok T&C ditaruh utuh di satu halaman (tidak dipecah antar halaman), cukup untuk daftar T&C normal.
    const columns = [0, 1].map((column) =>
      terms
        .filter((_, i) => i % 2 === column)
        .map((term) => doc.splitTextToSize(clean(term), columnWidth - 8) as string[]),
    );
    const heightOf = (cells: string[][]) => cells.reduce((sum, c) => sum + c.length * style.termsLine + style.termsRowGap, 0);
    const blockHeight = Math.max(...columns.map(heightOf));
    ensureSpace(blockHeight);
    font("normal", 8.5, style.termsColor);
    columns.forEach((cells, column) => {
      const x = MARGIN + column * columnWidth;
      let cy = y;
      for (const text of cells) {
        doc.text("•", x + style.termsIndent, cy);
        doc.text(text, x + style.termsIndent + 3, cy);
        cy += text.length * style.termsLine + style.termsRowGap;
      }
    });
    y += blockHeight;
  }

  y += style.closingGap;
  // Penutup dan tanda tangan tidak boleh terpisah halaman.
  ensureSpace(30 + style.signatureHeight);
  font("normal", style.closingSize, style.closingColor);
  const closing: string[] = doc.splitTextToSize(clean(letter.closing || DEFAULT_CLOSING), CONTENT_WIDTH);
  doc.text(closing, MARGIN, y);
  y += style.greetingGap + (closing.length - 1) * 4.5;
  doc.text("Hormat Kami,", MARGIN, y);
  y += 5;
  font("bold", style.closingSize, style.closingColor);
  doc.text(letter.companyName, MARGIN, y);
  y += style.signatureGap;
  if (letter.signature) {
    const { width, height } = letter.signature;
    const scale = Math.min(style.signatureHeight / height, style.signatureMaxWidth / width);
    addImage(letter.signature, MARGIN, y, width * scale, height * scale);
  }
  y += style.signatureHeight + style.signerGap;
  font("bold", 10);
  doc.text(letter.signer.name, MARGIN, y);
  y += style.signerTitleGap;
  font("normal", 10, style.signerTitleColor);
  doc.text(letter.signer.title, MARGIN, y);

  // Gambar yang tidak disisipkan di tabel dikumpulkan di halaman lampiran.
  const attachments = inlineImages
    ? []
    : [...letter.lines, ...alternatives].flatMap((line) =>
        (line.images ?? []).map((image) => ({ ...image, caption: image.caption || line.name })),
      );
  if (attachments.length > 0) {
    doc.addPage();
    font("bold", 12, BLUE);
    doc.text("LAMPIRAN", MARGIN, style.attachmentTitleY);
    y = 20;
    const columns = attachments.length === 1 ? 1 : (letter.images?.columns ?? 1);
    const gap = 4;
    const width = (CONTENT_WIDTH - gap * (columns - 1)) / columns;
    for (let i = 0; i < attachments.length; i += columns) {
      const cells = attachments.slice(i, i + columns).map((image) => {
        const scale = Math.min(width / image.width, IMAGE_MAX_HEIGHT / image.height);
        font(style.captionStyle, 10);
        const caption: string[] = doc.splitTextToSize(clean(image.caption), width);
        return { image, caption, width: image.width * scale, height: image.height * scale };
      });
      const rowHeight = Math.max(...cells.map((c) => c.caption.length * 4.5 + 2 + c.height));
      ensureSpace(rowHeight);
      cells.forEach((cell, column) => {
        const x = MARGIN + column * (width + gap);
        font(style.captionStyle, 10, style.captionColor);
        doc.text(cell.caption, x, y, { baseline: "top" });
        addImage(cell.image, x + (width - cell.width) / 2, y + cell.caption.length * 4.5 + 2, cell.width, cell.height);
      });
      y += rowHeight + gap;
    }
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    font("normal", 8, style.pageNumberColor);
    doc.text(`Halaman ${page} dari ${pages}`, RIGHT, footerHeight ? 297 - footerHeight - 3 : 290, { align: "right" });
  }

  return doc;
}
