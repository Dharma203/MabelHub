import * as XLSX from "xlsx-js-style";
import { getSuggestedProjectStatus } from "./project-status-helper";

export type ProjectContractExportItem = {
  nomorKontrak: string;
  perusahaan?: string;
  bendera?: string;
  instansi?: string;
  namaPengadaan?: string;
  tanggalKontrak?: string;
  tanggalBerakhirKontrak?: string;
  nominalKontrak?: number;
  biayaLainnya?: number;
  biayaLainnyaItems?: Array<{ jumlah: number }>;
  pajak?: number;
  pajakItems?: Array<{ jumlah: number }>;
  statusBuktiPotong?: string;
  marketing?: string;
  pic?: string;
  status?: string;
  dokSales?: string;
  alasanPenolakan?: string;
  pembayaran?: Array<{
    id?: string;
    tanggal: string;
    jumlah: number;
    keterangan?: string;
    createdBy?: string;
  }>;
  pembayaranAudit?: Array<{
    id: string;
    action: "EDIT" | "DELETE" | string;
    paymentId: string;
    tanggal: string;
    user: string;
    role?: string;
    oldData: {
      tanggal: string;
      jumlah: number;
      keterangan?: string;
    };
    newData?: {
      tanggal: string;
      jumlah: number;
      keterangan?: string;
    };
    reason?: string;
  }>;
  dokVerifikasi?: {
    status?: string;
    alasanPenolakan?: string;
    verifiedBy?: string;
    verifiedAt?: string;
  };
  [key: string]: any;
};

export type DataProjectExportMeta = {
  today: string;
  exportedBy: string;
  exportedAt: Date;
  filters: { label: string; value: string }[];
};

const BORDER_THIN = { style: "thin", color: { rgb: "CBD5E1" } };
const BORDERS = {
  top: BORDER_THIN,
  bottom: BORDER_THIN,
  left: BORDER_THIN,
  right: BORDER_THIN,
};

const HEADER_STYLE = {
  font: { bold: true, color: { rgb: "FFFFFF" }, sz: 11 },
  fill: { patternType: "solid", fgColor: { rgb: "1E40AF" } }, // Dark Blue
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: BORDERS,
};

const EXCEL_EPOCH_OFFSET = 25_569;

function toExcelSerial(dateStr: string): number | null {
  if (!dateStr || dateStr.length < 10) return null;
  const t = new Date(dateStr.slice(0, 10)).getTime();
  if (isNaN(t)) return null;
  const days = Math.floor(t / 86_400_000);
  return days + EXCEL_EPOCH_OFFSET;
}

type ColumnDef = {
  header: string;
  width: number;
  kind: "text" | "number" | "money" | "date" | "center" | "wrap";
  getValue: (item: ProjectContractExportItem, no: number) => string | number | null;
  getStyle?: (item: ProjectContractExportItem) => object | undefined;
};

export const DATA_PROJECT_COLUMNS: ColumnDef[] = [
  {
    header: "No",
    width: 6,
    kind: "center",
    getValue: (_item, no) => no,
  },
  {
    header: "No. Kontrak",
    width: 26,
    kind: "text",
    getValue: (item) => item.nomorKontrak || "-",
  },
  {
    header: "Sales / Marketing",
    width: 20,
    kind: "text",
    getValue: (item) => item.marketing || "-",
  },
  {
    header: "Bendera / PT",
    width: 22,
    kind: "text",
    getValue: (item) => item.bendera || item.perusahaan || "-",
  },
  {
    header: "Instansi",
    width: 30,
    kind: "wrap",
    getValue: (item) => item.instansi || "-",
  },
  {
    header: "Nama Pengadaan",
    width: 36,
    kind: "wrap",
    getValue: (item) => item.namaPengadaan || "-",
  },
  {
    header: "Tgl Kontrak",
    width: 15,
    kind: "date",
    getValue: (item) => item.tanggalKontrak || null,
  },
  {
    header: "Tgl Berakhir",
    width: 15,
    kind: "date",
    getValue: (item) => item.tanggalBerakhirKontrak || null,
  },
  {
    header: "Nilai Kontrak (Rp)",
    width: 22,
    kind: "money",
    getValue: (item) => Number(item.nominalKontrak) || 0,
  },
  {
    header: "Biaya Lainnya (Rp)",
    width: 20,
    kind: "money",
    getValue: (item) =>
      Array.isArray(item.biayaLainnyaItems)
        ? item.biayaLainnyaItems.reduce((sum, p) => sum + (Number(p.jumlah) || 0), 0)
        : Number(item.biayaLainnya) || 0,
  },
  {
    header: "Pajak (Rp)",
    width: 20,
    kind: "money",
    getValue: (item) =>
      Array.isArray(item.pajakItems)
        ? item.pajakItems.reduce((sum, p) => sum + (Number(p.jumlah) || 0), 0)
        : Number(item.pajak) || 0,
  },
  {
    header: "Bukti Potong Pajak",
    width: 20,
    kind: "center",
    getValue: (item) => {
      const p = Array.isArray(item.pajakItems)
        ? item.pajakItems.reduce((sum, x) => sum + (Number(x.jumlah) || 0), 0)
        : Number(item.pajak) || 0;
      if (p <= 0) return "-";
      return item.statusBuktiPotong || "Belum Diterima";
    },
    getStyle: (item) => {
      const p = Array.isArray(item.pajakItems)
        ? item.pajakItems.reduce((sum, x) => sum + (Number(x.jumlah) || 0), 0)
        : Number(item.pajak) || 0;
      if (p <= 0) return undefined;
      const bp = item.statusBuktiPotong || "Belum Diterima";
      if (bp === "Sudah Diterima") {
        return { font: { bold: true, color: { rgb: "047857" } }, fill: { patternType: "solid", fgColor: { rgb: "D1FAE5" } } };
      }
      return { font: { bold: true, color: { rgb: "B45309" } }, fill: { patternType: "solid", fgColor: { rgb: "FEF3C7" } } };
    },
  },
  {
    header: "Total Terbayar (Rp)",
    width: 22,
    kind: "money",
    getValue: (item) => {
      const pays = item.pembayaran || [];
      return pays.reduce((sum, p) => sum + (Number(p.jumlah) || 0), 0);
    },
  },
  {
    header: "Sisa Tagihan (Rp)",
    width: 22,
    kind: "money",
    getValue: (item) => {
      const nominal = Number(item.nominalKontrak) || 0;
      const pays = item.pembayaran || [];
      const totalBayar = pays.reduce((sum, p) => sum + (Number(p.jumlah) || 0), 0);
      return Math.max(0, nominal - totalBayar);
    },
  },
  {
    header: "Status Pembayaran",
    width: 18,
    kind: "center",
    getValue: (item) => {
      const nominal = Number(item.nominalKontrak) || 0;
      const pays = item.pembayaran || [];
      const totalBayar = pays.reduce((sum, p) => sum + (Number(p.jumlah) || 0), 0);
      const isLunas = nominal > 0 && totalBayar >= nominal;
      return isLunas ? "LUNAS" : "BELUM LUNAS";
    },
    getStyle: (item) => {
      const nominal = Number(item.nominalKontrak) || 0;
      const pays = item.pembayaran || [];
      const totalBayar = pays.reduce((sum, p) => sum + (Number(p.jumlah) || 0), 0);
      const isLunas = nominal > 0 && totalBayar >= nominal;
      return isLunas
        ? { font: { bold: true, color: { rgb: "047857" } }, fill: { patternType: "solid", fgColor: { rgb: "D1FAE5" } } }
        : { font: { color: { rgb: "B91C1C" } }, fill: { patternType: "solid", fgColor: { rgb: "FEE2E2" } } };
    },
  },
  {
    header: "Jumlah Termin",
    width: 14,
    kind: "center",
    getValue: (item) => (item.pembayaran || []).length,
  },
  {
    header: "Rincian Pembayaran Masuk",
    width: 44,
    kind: "wrap",
    getValue: (item) => {
      const pays = item.pembayaran || [];
      if (pays.length === 0) return "-";
      return pays
        .map((p, idx) => {
          const tgl = p.tanggal || "-";
          const nom = (Number(p.jumlah) || 0).toLocaleString("id-ID");
          const ket = p.keterangan ? ` (${p.keterangan})` : "";
          return `Termin ${idx + 1}: ${tgl} Rp ${nom}${ket}`;
        })
        .join(";\n");
    },
  },
  {
    header: "PIC Admin",
    width: 18,
    kind: "text",
    getValue: (item) => item.pic || "-",
  },
  {
    header: "Dokumen Sales",
    width: 18,
    kind: "center",
    getValue: (item) => item.dokSales || "Belum Upload",
    getStyle: (item) => {
      const ds = item.dokSales;
      if (ds === "Disetujui" || ds === "Sudah Upload") {
        return { font: { bold: true, color: { rgb: "047857" } }, fill: { patternType: "solid", fgColor: { rgb: "D1FAE5" } } };
      }
      if (ds === "Ditolak") {
        return { font: { bold: true, color: { rgb: "B91C1C" } }, fill: { patternType: "solid", fgColor: { rgb: "FEE2E2" } } };
      }
      if (ds === "Proses Verifikasi") {
        return { font: { bold: true, color: { rgb: "B45309" } }, fill: { patternType: "solid", fgColor: { rgb: "FEF3C7" } } };
      }
      return { font: { color: { rgb: "64748B" } } };
    },
  },
  {
    header: "Alasan Penolakan Dok.",
    width: 32,
    kind: "wrap",
    getValue: (item) => item.alasanPenolakan || item.dokVerifikasi?.alasanPenolakan || "-",
  },
  {
    header: "Status Project",
    width: 18,
    kind: "center",
    getValue: (item) => item.status || "PENAGIHAN",
    getStyle: (item) => {
      const st = (item.status || "PENAGIHAN").toUpperCase();
      if (st === "DONE PROJECT") {
        return { font: { bold: true, color: { rgb: "047857" } }, fill: { patternType: "solid", fgColor: { rgb: "D1FAE5" } } };
      }
      if (st === "PENDING") {
        return { font: { bold: true, color: { rgb: "B45309" } }, fill: { patternType: "solid", fgColor: { rgb: "FEF3C7" } } };
      }
      if (st === "CANCEL") {
        return { font: { bold: true, color: { rgb: "BE123C" } }, fill: { patternType: "solid", fgColor: { rgb: "FFE4E6" } } };
      }
      return { font: { bold: true, color: { rgb: "1D4ED8" } }, fill: { patternType: "solid", fgColor: { rgb: "DBEAFE" } } };
    },
  },
  {
    header: "Usulan Status Sistem",
    width: 22,
    kind: "center",
    getValue: (item) => {
      const sug = getSuggestedProjectStatus(item);
      return sug.status;
    },
  },
  {
    header: "Alasan Usulan Status",
    width: 38,
    kind: "wrap",
    getValue: (item) => {
      const sug = getSuggestedProjectStatus(item);
      return sug.reason;
    },
  },
];

function formatCell(
  kind: ColumnDef["kind"],
  val: string | number | null,
  extraStyle?: object
): XLSX.CellObject {
  const baseAlign: Record<string, unknown> = { vertical: "top" };
  if (kind === "center") baseAlign.horizontal = "center";
  if (kind === "wrap") baseAlign.wrapText = true;

  const base = {
    border: BORDERS,
    alignment: baseAlign,
    ...(extraStyle || {}),
  };

  if (kind === "money") {
    return {
      t: "n",
      v: Number(val) || 0,
      z: '"Rp "#,##0',
      s: { ...base, alignment: { vertical: "top", horizontal: "right" } },
    };
  }

  if (kind === "number") {
    return {
      t: "n",
      v: Number(val) || 0,
      z: "#,##0",
      s: { ...base, alignment: { vertical: "top", horizontal: "right" } },
    };
  }

  if (kind === "date") {
    if (!val) return { t: "s", v: "-", s: base };
    const serial = toExcelSerial(String(val));
    if (serial !== null) {
      return {
        t: "n",
        v: serial,
        z: "dd-mmm-yyyy",
        s: { ...base, alignment: { vertical: "top", horizontal: "center" } },
      };
    }
    return { t: "s", v: String(val), s: base };
  }

  return {
    t: "s",
    v: String(val ?? "-"),
    s: base,
  };
}

function formatAuditTimestamp(d?: string): string {
  if (!d) return "-";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return String(d);
  return `${dt.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })} ${dt.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

function buildTerminColumns(maxTermin: number): ColumnDef[] {
  const cols: ColumnDef[] = [];
  for (let i = 0; i < maxTermin; i++) {
    const terminNo = i + 1;
    cols.push({
      header: `Termin ${terminNo} (Rp)`,
      width: 19,
      kind: "money",
      getValue: (item) => {
        const pay = (item.pembayaran || [])[i];
        return pay ? Number(pay.jumlah) || 0 : null;
      },
    });
    cols.push({
      header: `Ket. Termin ${terminNo}`,
      width: 26,
      kind: "wrap",
      getValue: (item) => {
        const pay = (item.pembayaran || [])[i];
        if (!pay) return "-";
        const tgl = pay.tanggal || "-";
        const ket = pay.keterangan ? ` (${pay.keterangan})` : "";
        return `${tgl}${ket}`;
      },
    });
  }
  return cols;
}

const TERMIN_HISTORY_COLUMN: ColumnDef = {
  header: "History Perubahan Termin",
  width: 52,
  kind: "wrap",
  getValue: (item) => {
    const audits = item.pembayaranAudit || [];
    if (audits.length === 0) return "-";

    const pays = item.pembayaran || [];
    return audits
      .map((a, idx) => {
        const terminIdx = pays.findIndex((p) => p.id && p.id === a.paymentId);
        const terminTag = terminIdx >= 0 ? `Termin ${terminIdx + 1}` : "Termin";
        const actionLabel = a.action === "DELETE" ? "DIHAPUS" : "DIEDIT";
        const who = a.user || "Admin";
        const when = formatAuditTimestamp(a.tanggal);
        const oldNom = (Number(a.oldData?.jumlah) || 0).toLocaleString("id-ID");
        const oldKet = a.oldData?.keterangan ? ` (${a.oldData.keterangan})` : "";
        const oldStr = `${a.oldData?.tanggal || "-"} Rp ${oldNom}${oldKet}`;

        let detail = `[${idx + 1}] ${terminTag} ${actionLabel} (${when} oleh ${who})\nSebelum: ${oldStr}`;
        if (a.newData) {
          const newNom = (Number(a.newData.jumlah) || 0).toLocaleString("id-ID");
          const newKet = a.newData.keterangan ? ` (${a.newData.keterangan})` : "";
          detail += `\nSesudah: ${a.newData.tanggal || "-"} Rp ${newNom}${newKet}`;
        }
        if (a.reason) {
          detail += `\nAlasan: ${a.reason}`;
        }
        return detail;
      })
      .join("\n\n");
  },
  getStyle: (item) => {
    if ((item.pembayaranAudit || []).length > 0) {
      return {
        font: { color: { rgb: "92400E" } },
        fill: { patternType: "solid", fgColor: { rgb: "FEF3C7" } },
      };
    }
    return undefined;
  },
};

export function buildDataProjectWorkbook(
  items: ProjectContractExportItem[],
  meta: DataProjectExportMeta
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  // Hitung jumlah termin maksimal & apakah ada history perubahan termin
  const maxTerminCount = items.reduce(
    (max, item) => Math.max(max, (item.pembayaran || []).length),
    0
  );
  const hasTerminHistory = items.some(
    (item) => (item.pembayaranAudit || []).length > 0
  );

  const terminCols = maxTerminCount > 0 ? buildTerminColumns(maxTerminCount) : [];
  const rincianIdx = DATA_PROJECT_COLUMNS.findIndex(
    (c) => c.header === "Rincian Pembayaran Masuk"
  );
  const insertAt = rincianIdx >= 0 ? rincianIdx + 1 : DATA_PROJECT_COLUMNS.length;

  const columns: ColumnDef[] = [
    ...DATA_PROJECT_COLUMNS.slice(0, insertAt),
    ...terminCols,
    ...DATA_PROJECT_COLUMNS.slice(insertAt),
    ...(hasTerminHistory ? [TERMIN_HISTORY_COLUMN] : []),
  ];

  // ─── Sheet 1: Data Project ───
  const ws: XLSX.WorkSheet = {};
  const lastCol = columns.length - 1;

  // Header Row
  columns.forEach((col, c) => {
    ws[XLSX.utils.encode_cell({ r: 0, c })] = {
      t: "s",
      v: col.header,
      s: HEADER_STYLE,
    };
  });

  // Data Rows
  items.forEach((item, rIdx) => {
    columns.forEach((col, cIdx) => {
      const val = col.getValue(item, rIdx + 1);
      const style = col.getStyle ? col.getStyle(item) : undefined;
      if (col.kind === "money" && val === null) {
        ws[XLSX.utils.encode_cell({ r: rIdx + 1, c: cIdx })] = formatCell(
          "center",
          "-",
          style
        );
      } else {
        ws[XLSX.utils.encode_cell({ r: rIdx + 1, c: cIdx })] = formatCell(
          col.kind,
          val,
          style
        );
      }
    });
  });

  const lastRow = Math.max(items.length, 0);
  ws["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: lastRow, c: lastCol },
  });
  ws["!cols"] = columns.map((c) => ({ wch: c.width }));
  ws["!rows"] = [{ hpt: 30 }]; // header height
  ws["!autofilter"] = { ref: ws["!ref"] };

  XLSX.utils.book_append_sheet(wb, ws, "Data Project");

  // ─── Sheet 2: Ringkasan & Filter ───
  const totalNominal = items.reduce((s, c) => s + (Number(c.nominalKontrak) || 0), 0);
  const totalTerbayar = items.reduce((s, c) => {
    const pays = c.pembayaran || [];
    return s + pays.reduce((pSum, p) => pSum + (Number(p.jumlah) || 0), 0);
  }, 0);
  const totalSisa = Math.max(0, totalNominal - totalTerbayar);
  const countDone = items.filter((c) => (c.status || "").toUpperCase() === "DONE PROJECT").length;
  const countPenagihan = items.filter((c) => (c.status || "").toUpperCase() === "PENAGIHAN").length;
  const countPending = items.filter((c) => (c.status || "").toUpperCase() === "PENDING").length;
  const countCancel = items.filter((c) => (c.status || "").toUpperCase() === "CANCEL").length;

  const summaryData: (string | number)[][] = [
    ["Laporan Data Project (MabelHub)", ""],
    ["Waktu Ekspor", meta.today],
    ["Diekspor Oleh", meta.exportedBy || "Admin"],
    ["Total Project", items.length],
    ["", ""],
    ["Ringkasan Keuangan", ""],
    ["Total Nilai Kontrak", `Rp ${totalNominal.toLocaleString("id-ID")}`],
    ["Total Terbayar", `Rp ${totalTerbayar.toLocaleString("id-ID")}`],
    ["Total Sisa Tagihan", `Rp ${totalSisa.toLocaleString("id-ID")}`],
    ["", ""],
    ["Status Project", ""],
    ["DONE PROJECT", `${countDone} project`],
    ["PENAGIHAN", `${countPenagihan} project`],
    ["PENDING", `${countPending} project`],
    ["CANCEL", `${countCancel} project`],
    ["", ""],
    ["Filter yang Diterapkan", ""],
  ];

  if (meta.filters.length === 0) {
    summaryData.push(["Filter", "Semua Data (Tanpa Filter Khusus)"]);
  } else {
    meta.filters.forEach((f) => {
      summaryData.push([f.label, f.value]);
    });
  }

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
  wsSummary["!cols"] = [{ wch: 25 }, { wch: 45 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, "Ringkasan Filter");

  return wb;
}

