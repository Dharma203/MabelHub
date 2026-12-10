"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import { useSession } from "@/components/session/SessionProvider";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Search,
  RotateCw,
  Pencil,
  X,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Calendar,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  FileText,
  Building2,
  ExternalLink,
  Tag,
  ImageIcon,
  Video,
  Eye,
  Loader2,
  Receipt,
  Plus,
  Trash2,
  Wallet,
  Sparkles,
  Download,
  History,
  Save,
  ArrowRight,
  Filter,
} from "lucide-react";
import { getSuggestedProjectStatus } from "@/lib/project-status-helper";
import { buildDataProjectWorkbook } from "@/lib/data-project-export";
import * as XLSX from "xlsx-js-style";

export type PembayaranItem = {
  id: string;
  tanggal: string; // YYYY-MM-DD
  jumlah: number;
  keterangan?: string;
  createdAt?: string | Date;
  createdBy?: string;
};

export type PembayaranAuditItem = {
  id: string;
  action: "EDIT" | "DELETE";
  paymentId: string;
  tanggal: string; // ISO timestamp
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
};

export type HistoryChange = {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
};

export type HistoryEntry = {
  id: string;
  at: string | Date;
  by: string;
  role?: string;
  action: "CREATE" | "UPDATE" | "DELETE" | "BULK_UPDATE" | string;
  changes?: HistoryChange[];
  note?: string;
};

const HISTORY_ACTION_META: Record<string, { label: string; cls: string }> = {
  CREATE: { label: "Kontrak Dibuat", cls: "bg-emerald-50 text-emerald-700 border border-emerald-200" },
  UPDATE: { label: "Perubahan Data", cls: "bg-blue-50 text-blue-700 border border-blue-200" },
  DELETE: { label: "Data Dihapus", cls: "bg-rose-50 text-rose-700 border border-rose-200" },
  BULK_UPDATE: { label: "Perubahan Massal", cls: "bg-violet-50 text-violet-700 border border-violet-200" },
};

type Penagihan = {
  tanggalMulai?: string;
  tanggalBerakhir?: string;
  nominalPenagihan?: number;
};

type Contract = {
  nomorKontrak: string;
  perusahaan?: string;
  requestIds?: string[];
  instansi?: string;
  tanggalKontrak?: string;
  namaPengadaan?: string;
  nominalKontrak?: number;
  biayaLainnya?: number;
  biayaLainnyaItems?: PembayaranItem[];
  biayaLainnyaAudit?: PembayaranAuditItem[];
  pajak?: number;
  pajakItems?: PembayaranItem[];
  pajakAudit?: PembayaranAuditItem[];
  bendera?: string;
  marketing?: string;
  pic?: string;
  tanggalBerakhirKontrak?: string;
  status?: string;
  statusBuktiPotong?: string;
  dokSales?: string;
  penagihan?: Penagihan;
  pembayaran?: PembayaranItem[];
  pembayaranAudit?: PembayaranAuditItem[];
  history?: HistoryEntry[];
  [key: string]: any;
};

type FinancialKind = "biayaLainnya" | "pajak";

const FINANCIAL_KIND_META: Record<
  FinancialKind,
  {
    itemsKey: "biayaLainnyaItems" | "pajakItems";
    auditKey: "biayaLainnyaAudit" | "pajakAudit";
    totalKey: "biayaLainnya" | "pajak";
    idPrefix: string;
    label: string;
    title: string;
    addTitle: string;
    addSubtitle: string;
    notePlaceholder: string;
    auditLabel: string;
  }
> = {
  biayaLainnya: {
    itemsKey: "biayaLainnyaItems",
    auditKey: "biayaLainnyaAudit",
    totalKey: "biayaLainnya",
    idPrefix: "biaya",
    label: "Biaya Lainnya",
    title: "Pencatatan Biaya Lainnya",
    addTitle: "Tambah Catatan Biaya Lainnya",
    addSubtitle: "Catat pengeluaran atau biaya tambahan terkait project",
    notePlaceholder: "Contoh: Biaya kirim, Akomodasi teknisi, ATK, Materai...",
    auditLabel: "BIAYA LAINNYA",
  },
  pajak: {
    itemsKey: "pajakItems",
    auditKey: "pajakAudit",
    totalKey: "pajak",
    idPrefix: "pjk",
    label: "Pajak",
    title: "Pencatatan Pajak",
    addTitle: "Tambah Catatan Pajak",
    addSubtitle: "Catat rincian pemotongan atau setoran pajak project",
    notePlaceholder: "Contoh: PPN 11%, PPh 22 (1.5%), PPh 23 (2%)...",
    auditLabel: "PAJAK",
  },
};

// Satu versi dokumentasi project yang sudah diarsipkan (dari ?riwayat=1)
type DokBarangArsip = {
  unitProduk?: string;
  fotoSerahTerima?: string;
  fotoBarang?: string;
  videoBarang?: string;
};
type DokVersiArsip = {
  version?: number;
  namaSales?: string;
  tanggalReport?: string;
  createdAt?: string;
  archivedAt?: string;
  archivedBy?: string;
  barang?: DokBarangArsip[];
};

type SortField =
  | "no"
  | "marketing"
  | "bendera"
  | "instansi"
  | "nomorKontrak"
  | "tanggalKontrak"
  | "nominalKontrak"
  | "biayaLainnya"
  | "pajak"
  | "statusBuktiPotong"
  | "terbayar"
  | "sisa"
  | "pic"
  | "dokSales"
  | "status";

function getTotalTerbayar(c: Contract): number {
  if (!c.pembayaran || !Array.isArray(c.pembayaran)) return 0;
  return c.pembayaran.reduce((sum, p) => sum + (Number(p.jumlah) || 0), 0);
}

function getEffectiveFinancialItems(c: Contract, kind: FinancialKind): PembayaranItem[] {
  const { itemsKey, totalKey } = FINANCIAL_KIND_META[kind];
  const list = c[itemsKey];
  if (Array.isArray(list)) return list;
  const legacyVal = Number(c[totalKey]) || 0;
  if (legacyVal > 0) {
    return [
      {
        id: `legacy_${kind}`,
        tanggal: c.tanggalKontrak || new Date().toISOString().split("T")[0],
        jumlah: legacyVal,
        keterangan: "Nominal awal (input sebelumnya)",
        createdBy: "Sistem",
      },
    ];
  }
  return [];
}

function getTotalFinancial(c: Contract, kind: FinancialKind): number {
  return getEffectiveFinancialItems(c, kind).reduce(
    (sum, item) => sum + (Number(item.jumlah) || 0),
    0
  );
}

function getSisaTagihan(c: Contract): number {
  const nominal = Number(c.nominalKontrak) || 0;
  const terbayar = getTotalTerbayar(c);
  return nominal - terbayar;
}

function fmtDate(d?: string) {
  if (!d) return "—";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function fmtCurrency(n?: number) {
  if (typeof n !== "number" || isNaN(n) || n === 0) return "—";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

function fmtCurrencyWithZero(n?: number) {
  if (typeof n !== "number" || isNaN(n)) return "Rp 0";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

function fmtDateTime(d?: string | Date) {
  if (!d) return "—";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return String(d);
  return `${dt.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })} ${dt.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  })} WIB`;
}

function DataProjectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const perusahaanQuery = searchParams.get("perusahaan") || "";
  const nomorKontrakQuery = searchParams.get("nomorKontrak") || "";
  const marketingQuery = searchParams.get("marketing") || "";
  const { user, loading: sessionLoading } = useSession();

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  // Filters
  const [searchTerm, setSearchTerm] = useState(nomorKontrakQuery);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filterMarketing, setFilterMarketing] = useState(marketingQuery || "Semua");
  const [filterBendera, setFilterBendera] = useState("Semua");
  const [filterPic, setFilterPic] = useState("Semua");
  const [filterStatus, setFilterStatus] = useState("Semua");
  const [filterDokSales, setFilterDokSales] = useState("Semua");
  const [filterSisaPenagihan, setFilterSisaPenagihan] = useState("Semua");
  const [filterSisaPajak, setFilterSisaPajak] = useState("Semua");

  // Sorting
  const [sortField, setSortField] = useState<SortField>("tanggalKontrak");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Detail Modal State
  const [selectedDetail, setSelectedDetail] = useState<Contract | null>(null);
  const [dokDetail, setDokDetail] = useState<any>(null);
  const [dokRiwayat, setDokRiwayat] = useState<DokVersiArsip[]>([]); // versi dokumentasi yang sudah diarsipkan
  const [loadingDok, setLoadingDok] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<{
    url: string;
    title: string;
    isVideo?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!selectedDetail?.nomorKontrak) {
      setDokDetail(null);
      setDokRiwayat([]);
      return;
    }
    let active = true;
    setLoadingDok(true);
    fetch(
      `/api/dokumentasi-project?nomorKontrak=${encodeURIComponent(
        selectedDetail.nomorKontrak
      )}&riwayat=1`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active) {
          setDokDetail(json?.data || null);
          setDokRiwayat(Array.isArray(json?.riwayat) ? json.riwayat : []);
        }
      })
      .catch(() => {
        if (active) {
          setDokDetail(null);
          setDokRiwayat([]);
        }
      })
      .finally(() => {
        if (active) setLoadingDok(false);
      });

    return () => {
      active = false;
    };
  }, [selectedDetail?.nomorKontrak]);

  // Edit Modal State (status & dokumen)
  const [editingContract, setEditingContract] = useState<Contract | null>(null);
  const [editStatus, setEditStatus] = useState("PENAGIHAN");
  const [editStatusBuktiPotong, setEditStatusBuktiPotong] = useState("Belum Diterima");
  const [editDokSales, setEditDokSales] = useState("Proses Verifikasi");
  const [editAlasanPenolakan, setEditAlasanPenolakan] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [modalError, setModalError] = useState("");
  const [modalSuccess, setModalSuccess] = useState("");

  // Inline loading state (untuk toggle Bukti Potong Pajak)
  const [savingInlineField, setSavingInlineField] = useState<string | null>(null);

  // History Modal State (muncul saat kolom diklik)
  const [selectedHistory, setSelectedHistory] = useState<{
    contract: Contract;
    focusedField?: string;
    focusedLabel?: string;
  } | null>(null);
  const [activeHistoryFilter, setActiveHistoryFilter] = useState<string>("ALL");

  const openColumnHistory = (
    c: Contract,
    focusedField?: string,
    focusedLabel?: string
  ) => {
    setSelectedHistory({
      contract: c,
      focusedField,
      focusedLabel,
    });
    setActiveHistoryFilter(focusedField || "ALL");
  };

  // Quick Verification State (di dalam modal detail)
  const [verifyingDok, setVerifyingDok] = useState(false);
  const [showTolakPrompt, setShowTolakPrompt] = useState(false);
  const [tolakReason, setTolakReason] = useState("");

  useEffect(() => {
    if (!sessionLoading) {
      if (!user) {
        router.replace("/");
      } else if (user.role !== "SUPERADMIN" && user.role !== "ADMIN") {
        router.replace("/dashboard-response");
      } else {
        fetchData();
      }
    }
  }, [user, sessionLoading, router, perusahaanQuery]);

  async function fetchData() {
    try {
      setLoading(true);
      setError("");
      const url = perusahaanQuery
        ? `/api/contracts?perusahaan=${encodeURIComponent(perusahaanQuery)}`
        : "/api/contracts";
      const res = await fetch(url);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mengambil data");
      setContracts(json.data || []);
    } catch (e: any) {
      setError(e.message || "Gagal mengambil data");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  const handleRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  // ─── Ekspor Excel ───
  const [exporting, setExporting] = useState(false);

  const handleExportExcel = () => {
    if (sortedContracts.length === 0) return;
    setExporting(true);
    try {
      const now = new Date();
      const todayStr = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(now) + " WIB";

      const activeFilters: { label: string; value: string }[] = [];
      if (filterStatus !== "Semua") activeFilters.push({ label: "Status Project", value: filterStatus });
      if (filterMarketing !== "Semua") activeFilters.push({ label: "Sales / Marketing", value: filterMarketing });
      if (filterBendera !== "Semua") activeFilters.push({ label: "Bendera / PT", value: filterBendera });
      if (filterPic !== "Semua") activeFilters.push({ label: "PIC Admin", value: filterPic });
      if (filterDokSales !== "Semua") activeFilters.push({ label: "Dokumen Sales", value: filterDokSales });
      if (filterSisaPenagihan !== "Semua") activeFilters.push({ label: "Sisa Penagihan", value: filterSisaPenagihan });
      if (filterSisaPajak !== "Semua") activeFilters.push({ label: "Sisa Penagihan Pajak", value: filterSisaPajak });
      if (searchTerm.trim()) activeFilters.push({ label: "Pencarian", value: searchTerm.trim() });

      const wb = buildDataProjectWorkbook(sortedContracts, {
        today: todayStr,
        exportedBy: user?.fullName || user?.username || "Admin",
        exportedAt: now,
        filters: activeFilters,
      });

      const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
      const blob = new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const dateTag = now.toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `data_project_${dateTag}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err?.message || "Gagal mengekspor Excel");
    } finally {
      setExporting(false);
    }
  };

  const handleResetFilter = () => {
    setSearchTerm("");
    setDateFrom("");
    setDateTo("");
    setFilterMarketing("Semua");
    setFilterBendera("Semua");
    setFilterPic("Semua");
    setFilterStatus("Semua");
    setFilterDokSales("Semua");
    setFilterSisaPenagihan("Semua");
    setFilterSisaPajak("Semua");
    setCurrentPage(1);
  };

  // Unique options for filters
  const uniqueMarketing = useMemo(() => {
    const set = new Set<string>();
    contracts.forEach((c) => {
      if (c.marketing) set.add(c.marketing);
    });
    return Array.from(set).sort();
  }, [contracts]);

  const uniqueBendera = useMemo(() => {
    const set = new Set<string>();
    contracts.forEach((c) => {
      if (c.bendera) set.add(c.bendera);
    });
    return Array.from(set).sort();
  }, [contracts]);

  const uniquePic = useMemo(() => {
    const set = new Set<string>();
    contracts.forEach((c) => {
      if (c.pic) set.add(c.pic);
    });
    return Array.from(set).sort();
  }, [contracts]);

  const uniqueStatus = useMemo(() => {
    const set = new Set<string>(["PENAGIHAN", "DONE PROJECT", "PENDING", "CANCEL"]);
    contracts.forEach((c) => {
      if (c.status) set.add(c.status);
    });
    return Array.from(set);
  }, [contracts]);

  const uniqueDokSales = useMemo(() => {
    const set = new Set<string>(["Belum Upload", "Proses Verifikasi", "Disetujui", "Ditolak", "Sudah Upload"]);
    contracts.forEach((c) => {
      if (c.dokSales) set.add(c.dokSales);
    });
    return Array.from(set);
  }, [contracts]);

  // Filtered and Sorted Contracts
  const filteredContracts = useMemo(() => {
    return contracts.filter((c) => {
      // Search term
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const matchInstansi = c.instansi?.toLowerCase().includes(q);
        const matchKontrak = c.nomorKontrak?.toLowerCase().includes(q);
        const matchMarketing = c.marketing?.toLowerCase().includes(q);
        const matchPic = c.pic?.toLowerCase().includes(q);
        const matchPengadaan = c.namaPengadaan?.toLowerCase().includes(q);
        if (!matchInstansi && !matchKontrak && !matchMarketing && !matchPic && !matchPengadaan) {
          return false;
        }
      }

      // Date range on tanggalKontrak
      if (dateFrom && c.tanggalKontrak && c.tanggalKontrak < dateFrom) {
        return false;
      }
      if (dateTo && c.tanggalKontrak && c.tanggalKontrak > dateTo) {
        return false;
      }

      // Dropdown filters
      if (filterMarketing !== "Semua" && c.marketing !== filterMarketing) {
        return false;
      }
      if (filterBendera !== "Semua" && c.bendera !== filterBendera) {
        return false;
      }
      if (filterPic !== "Semua" && c.pic !== filterPic) {
        return false;
      }
      if (filterStatus !== "Semua" && (c.status || "PENAGIHAN") !== filterStatus) {
        return false;
      }
      if (filterDokSales !== "Semua") {
        const val = c.dokSales || "Belum Upload";
        if (filterDokSales === "Disetujui") {
          if (val !== "Disetujui" && val !== "Sudah Upload") return false;
        } else {
          if (val !== filterDokSales) return false;
        }
      }

      // Filter Sisa Penagihan
      if (filterSisaPenagihan !== "Semua") {
        const nominal = Number(c.nominalKontrak) || 0;
        const terbayar = getTotalTerbayar(c);
        const sisa = Math.max(0, nominal - terbayar);
        if (filterSisaPenagihan === "Ada Sisa") {
          if (nominal <= 0 || sisa <= 0) return false;
        } else if (filterSisaPenagihan === "Lunas") {
          if (nominal <= 0 || sisa > 0) return false;
        } else if (filterSisaPenagihan === "Belum Ada Nominal") {
          if (nominal > 0) return false;
        }
      }

      // Filter Status Sisa Penagihan Pajak
      if (filterSisaPajak !== "Semua") {
        const p = getTotalFinancial(c, "pajak");
        const bpVal = c.statusBuktiPotong || "Belum Diterima";
        if (filterSisaPajak === "Ada Sisa Pajak") {
          if (p <= 0 || bpVal === "Sudah Diterima") return false;
        } else if (filterSisaPajak === "Pajak Selesai") {
          if (p <= 0 || bpVal !== "Sudah Diterima") return false;
        } else if (filterSisaPajak === "Tanpa Pajak") {
          if (p > 0) return false;
        }
      }

      return true;
    });
  }, [
    contracts,
    searchTerm,
    dateFrom,
    dateTo,
    filterMarketing,
    filterBendera,
    filterPic,
    filterStatus,
    filterDokSales,
    filterSisaPenagihan,
    filterSisaPajak,
  ]);

  const sortedContracts = useMemo(() => {
    return [...filteredContracts].sort((a, b) => {
      let valA: any = "";
      let valB: any = "";

      switch (sortField) {
        case "marketing":
          valA = a.marketing || "";
          valB = b.marketing || "";
          break;
        case "bendera":
          valA = a.bendera || "";
          valB = b.bendera || "";
          break;
        case "instansi":
          valA = a.instansi || "";
          valB = b.instansi || "";
          break;
        case "nomorKontrak":
          valA = a.nomorKontrak || "";
          valB = b.nomorKontrak || "";
          break;
        case "tanggalKontrak":
          valA = a.tanggalKontrak || "";
          valB = b.tanggalKontrak || "";
          break;
        case "nominalKontrak":
          valA = a.nominalKontrak || 0;
          valB = b.nominalKontrak || 0;
          break;
        case "biayaLainnya":
          valA = getTotalFinancial(a, "biayaLainnya");
          valB = getTotalFinancial(b, "biayaLainnya");
          break;
        case "pajak":
          valA = getTotalFinancial(a, "pajak");
          valB = getTotalFinancial(b, "pajak");
          break;
        case "statusBuktiPotong":
          valA = a.statusBuktiPotong || "Belum Diterima";
          valB = b.statusBuktiPotong || "Belum Diterima";
          break;
        case "terbayar":
          valA = getTotalTerbayar(a);
          valB = getTotalTerbayar(b);
          break;
        case "sisa":
          valA = getSisaTagihan(a);
          valB = getSisaTagihan(b);
          break;
        case "pic":
          valA = a.pic || "";
          valB = b.pic || "";
          break;
        case "dokSales":
          valA = a.dokSales || "";
          valB = b.dokSales || "";
          break;
        case "status":
          valA = a.status || "PENAGIHAN";
          valB = b.status || "PENAGIHAN";
          break;
        default:
          valA = a.tanggalKontrak || "";
          valB = b.tanggalKontrak || "";
      }

      if (typeof valA === "number" && typeof valB === "number") {
        return sortDirection === "asc" ? valA - valB : valB - valA;
      }

      const strA = String(valA).toLowerCase();
      const strB = String(valB).toLowerCase();
      if (strA < strB) return sortDirection === "asc" ? -1 : 1;
      if (strA > strB) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredContracts, sortField, sortDirection]);

  // Pagination Slice
  const totalItems = sortedContracts.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const paginatedContracts = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedContracts.slice(start, start + pageSize);
  }, [sortedContracts, currentPage, pageSize]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  // Helper untuk sinkronisasi state kontrak di semua modal aktif
  const syncContractState = (nomorKontrak: string, patch: Partial<Contract>, serverData?: any) => {
    const mergedPatch = { ...patch, ...(serverData || {}) };
    setContracts((prev) =>
      prev.map((c) => (c.nomorKontrak === nomorKontrak ? { ...c, ...mergedPatch } : c))
    );
    setSelectedDetail((prev) =>
      prev && prev.nomorKontrak === nomorKontrak ? { ...prev, ...mergedPatch } : prev
    );
    setEditingContract((prev) =>
      prev && prev.nomorKontrak === nomorKontrak ? { ...prev, ...mergedPatch } : prev
    );
    setPaymentContract((prev) =>
      prev && prev.nomorKontrak === nomorKontrak ? { ...prev, ...mergedPatch } : prev
    );
    setFinancialModal((prev) =>
      prev && prev.contract.nomorKontrak === nomorKontrak
        ? { ...prev, contract: { ...prev.contract, ...mergedPatch } }
        : prev
    );
    setSelectedHistory((prev) =>
      prev && prev.contract.nomorKontrak === nomorKontrak
        ? { ...prev, contract: { ...prev.contract, ...mergedPatch } }
        : prev
    );
  };

  // Open Edit Modal (status & dokumen)
  const openEditModal = (c: Contract) => {
    setEditingContract(c);
    const suggestion = getSuggestedProjectStatus(c);
    // Jika proyek memenuhi syarat DONE PROJECT tapi status saat ini belum, otomatis prioritaskan DONE PROJECT
    const initialStatus =
      !suggestion.isMatch && suggestion.status === "DONE PROJECT"
        ? "DONE PROJECT"
        : c.status || "PENAGIHAN";
    setEditStatus(initialStatus);
    const dokVal =
      c.dokSales === "Ditolak"
        ? "Ditolak"
        : c.dokSales === "Proses Verifikasi"
          ? "Proses Verifikasi"
          : "Disetujui";
    setEditDokSales(dokVal);
    setEditStatusBuktiPotong(c.statusBuktiPotong || "Belum Diterima");
    setEditAlasanPenolakan(c.alasanPenolakan || c.dokVerifikasi?.alasanPenolakan || "");
    setModalError("");
    setModalSuccess("");
  };

  // Terapkan usulan status otomatis langsung (one-click)
  const handleApplySuggestedStatus = async (contract: Contract, targetStatus: string) => {
    try {
      const res = await fetch(
        `/api/contracts/${encodeURIComponent(contract.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: targetStatus }),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memperbarui status");

      syncContractState(contract.nomorKontrak, { status: targetStatus }, json.data);
      if (editingContract && editingContract.nomorKontrak === contract.nomorKontrak) {
        setEditStatus(targetStatus);
      }
    } catch (err: any) {
      alert(err.message || "Gagal menerapkan usulan status");
    }
  };

  // Toggle cepat status Bukti Potong Pajak
  const handleToggleBuktiPotong = async (targetContract: Contract) => {
    const currentVal = targetContract.statusBuktiPotong || "Belum Diterima";
    const nextVal = currentVal === "Sudah Diterima" ? "Belum Diterima" : "Sudah Diterima";
    const key = `${targetContract.nomorKontrak}_statusBuktiPotong`;
    setSavingInlineField(key);
    try {
      const res = await fetch(
        `/api/contracts/${encodeURIComponent(targetContract.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ statusBuktiPotong: nextVal }),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mengubah status bukti potong pajak");

      syncContractState(targetContract.nomorKontrak, { statusBuktiPotong: nextVal }, json.data);
      if (editingContract && editingContract.nomorKontrak === targetContract.nomorKontrak) {
        setEditStatusBuktiPotong(nextVal);
      }
    } catch (err: any) {
      alert(err.message || "Gagal mengubah status bukti potong pajak");
    } finally {
      setSavingInlineField((cur) => (cur === key ? null : cur));
    }
  };

  // Save Modal (update status & dokumen)
  const handleSaveModal = async () => {
    if (!editingContract) return;
    setSavingEdit(true);
    setModalError("");
    setModalSuccess("");

    try {
      const payload: Record<string, any> = {
        status: editStatus,
        statusBuktiPotong: editStatusBuktiPotong,
      };
      // Status dokumen hanya bisa diubah jika dokumen sudah diupload
      if (editingContract.dokSales !== "Belum Upload") {
        payload.dokSales = editDokSales;
        if (editDokSales === "Ditolak") {
          if (!editAlasanPenolakan.trim()) {
            setModalError("Alasan penolakan wajib diisi ketika menolak dokumentasi");
            setSavingEdit(false);
            return;
          }
          payload.alasanPenolakan = editAlasanPenolakan.trim();
        }
      }

      const res = await fetch(
        `/api/contracts/${encodeURIComponent(editingContract.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan status");

      syncContractState(
        editingContract.nomorKontrak,
        {
          status: editStatus,
          statusBuktiPotong: editStatusBuktiPotong,
          ...(payload.dokSales ? { dokSales: payload.dokSales } : {}),
          ...(payload.dokSales === "Ditolak"
            ? { alasanPenolakan: payload.alasanPenolakan }
            : { alasanPenolakan: "" }),
        },
        json.data
      );

      setModalSuccess("Status berhasil diperbarui!");
      setTimeout(() => {
        setEditingContract(null);
      }, 800);
    } catch (err: any) {
      setModalError(err.message || "Gagal menyimpan status");
    } finally {
      setSavingEdit(false);
    }
  };

  // Quick Actions verifikasi dari Modal Detail Project
  const handleQuickApprove = async (nk: string) => {
    setVerifyingDok(true);
    try {
      // Periksa apakah proyek sudah lunas sehingga bisa langsung menjadi DONE PROJECT
      const currentContract = contracts.find((c) => c.nomorKontrak === nk);
      const totalBayar = (currentContract?.pembayaran || []).reduce(
        (s, p) => s + (Number(p.jumlah) || 0),
        0
      );
      const sisa = Math.max(0, (currentContract?.nominalKontrak || 0) - totalBayar);
      const isLunas = (currentContract?.nominalKontrak || 0) > 0 && sisa <= 0;
      const shouldAutoDone = isLunas && currentContract?.status !== "DONE PROJECT";

      const payload: any = { dokSales: "Disetujui" };
      if (shouldAutoDone) {
        payload.status = "DONE PROJECT";
      }

      const res = await fetch(`/api/contracts/${encodeURIComponent(nk)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyetujui dokumentasi");

      setContracts((prev) =>
        prev.map((c) =>
          c.nomorKontrak === nk
            ? {
                ...c,
                dokSales: "Disetujui",
                ...(shouldAutoDone ? { status: "DONE PROJECT" } : {}),
                alasanPenolakan: "",
                dokVerifikasi: {
                  ...(c.dokVerifikasi || {}),
                  status: "DISETUJUI",
                  verifiedBy: user?.fullName || user?.username || "Admin",
                  verifiedAt: new Date().toISOString(),
                },
              }
            : c
        )
      );
      setSelectedDetail((prev) =>
        prev && prev.nomorKontrak === nk
          ? {
              ...prev,
              dokSales: "Disetujui",
              ...(shouldAutoDone ? { status: "DONE PROJECT" } : {}),
              alasanPenolakan: "",
              dokVerifikasi: {
                ...(prev.dokVerifikasi || {}),
                status: "DISETUJUI",
                verifiedBy: user?.fullName || user?.username || "Admin",
                verifiedAt: new Date().toISOString(),
              },
            }
          : prev
      );
    } catch (e: any) {
      alert(e?.message || "Gagal menyetujui dokumentasi");
    } finally {
      setVerifyingDok(false);
    }
  };

  const handleQuickReject = async (nk: string) => {
    if (!tolakReason.trim()) return;
    setVerifyingDok(true);
    try {
      const res = await fetch(`/api/contracts/${encodeURIComponent(nk)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dokSales: "Ditolak", alasanPenolakan: tolakReason.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menolak dokumentasi");

      setContracts((prev) =>
        prev.map((c) =>
          c.nomorKontrak === nk
            ? {
                ...c,
                dokSales: "Ditolak",
                alasanPenolakan: tolakReason.trim(),
                dokVerifikasi: {
                  ...(c.dokVerifikasi || {}),
                  status: "DITOLAK",
                  alasanPenolakan: tolakReason.trim(),
                  verifiedBy: user?.fullName || user?.username || "Admin",
                  verifiedAt: new Date().toISOString(),
                },
              }
            : c
        )
      );
      setSelectedDetail((prev) =>
        prev && prev.nomorKontrak === nk
          ? {
              ...prev,
              dokSales: "Ditolak",
              alasanPenolakan: tolakReason.trim(),
              dokVerifikasi: {
                ...(prev.dokVerifikasi || {}),
                status: "DITOLAK",
                alasanPenolakan: tolakReason.trim(),
                verifiedBy: user?.fullName || user?.username || "Admin",
                verifiedAt: new Date().toISOString(),
              },
            }
          : prev
      );
      setShowTolakPrompt(false);
    } catch (e: any) {
      alert(e?.message || "Gagal menolak dokumentasi");
    } finally {
      setVerifyingDok(false);
    }
  };

  // Payment Modal & Form State
  const [paymentContract, setPaymentContract] = useState<Contract | null>(null);
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentNote, setPaymentNote] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [paymentSuccess, setPaymentSuccess] = useState("");

  // Edit Payment State
  const [editingPayment, setEditingPayment] = useState<PembayaranItem | null>(null);
  const [editPaymentDate, setEditPaymentDate] = useState("");
  const [editPaymentAmount, setEditPaymentAmount] = useState<number>(0);
  const [editPaymentNote, setEditPaymentNote] = useState("");
  const [editPaymentReason, setEditPaymentReason] = useState("");

  // Delete Payment Reason
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);
  const [deletePaymentReason, setDeletePaymentReason] = useState("");

  // Audit Log Tab
  const [paymentTab, setPaymentTab] = useState<"riwayat" | "audit">("riwayat");

  const openPaymentModal = (c: Contract) => {
    setPaymentContract(c);
    setPaymentDate(new Date().toISOString().split("T")[0]);
    setPaymentAmount(0);
    setPaymentNote("");
    setPaymentError("");
    setPaymentSuccess("");
    setEditingPayment(null);
    setDeletingPaymentId(null);
    setDeletePaymentReason("");
    setPaymentTab("riwayat");
  };

  const handleAddPayment = async (targetContract: Contract) => {
    if (!paymentDate) {
      setPaymentError("Tanggal pembayaran wajib diisi");
      return;
    }
    if (!paymentAmount || paymentAmount <= 0) {
      setPaymentError("Jumlah pembayaran harus lebih dari Rp 0");
      return;
    }

    // Validasi: cegah jumlah melebihi sisa tagihan
    const currentSisa = getSisaTagihan(targetContract);
    if (paymentAmount > currentSisa && currentSisa > 0) {
      setPaymentError(
        `Jumlah pembayaran (${fmtCurrencyWithZero(paymentAmount)}) melebihi sisa tagihan (Maks. ${fmtCurrencyWithZero(currentSisa)})`
      );
      return;
    }
    if (currentSisa <= 0 && (targetContract.nominalKontrak || 0) > 0) {
      setPaymentError("Kontrak ini sudah lunas. Tidak dapat menambah pembayaran.");
      return;
    }

    setSavingPayment(true);
    setPaymentError("");
    setPaymentSuccess("");

    try {
      const existingPayments = targetContract.pembayaran || [];
      const paymentItem: PembayaranItem = {
        id: `pay_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        tanggal: paymentDate,
        jumlah: paymentAmount,
        keterangan: paymentNote.trim(),
        createdAt: new Date().toISOString(),
        createdBy: user?.fullName || user?.username || "Admin",
      };

      const updatedPayments = [...existingPayments, paymentItem];

      // Periksa apakah pembayaran ini membuat kontrak lunas & memenuhi syarat DONE PROJECT
      const totalBayar = updatedPayments.reduce((s, p) => s + (Number(p.jumlah) || 0), 0);
      const sisa = Math.max(0, (targetContract.nominalKontrak || 0) - totalBayar);
      const isLunas = (targetContract.nominalKontrak || 0) > 0 && sisa <= 0;
      const dokApproved =
        targetContract.dokSales === "Disetujui" ||
        targetContract.dokSales === "Sudah Upload" ||
        targetContract.dokSales === "Proses Verifikasi";

      const shouldAutoDone = isLunas && dokApproved && targetContract.status !== "DONE PROJECT";

      const payload: any = {
        pembayaran: updatedPayments,
      };
      if (shouldAutoDone) {
        payload.status = "DONE PROJECT";
      }

      const res = await fetch(
        `/api/contracts/${encodeURIComponent(targetContract.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan pembayaran");

      // Update state in contracts, selectedDetail, and paymentContract
      setContracts((prev) =>
        prev.map((c) =>
          c.nomorKontrak === targetContract.nomorKontrak
            ? {
                ...c,
                pembayaran: updatedPayments,
                ...(shouldAutoDone ? { status: "DONE PROJECT" } : {}),
              }
            : c
        )
      );

      if (selectedDetail && selectedDetail.nomorKontrak === targetContract.nomorKontrak) {
        setSelectedDetail((prev) =>
          prev
            ? {
                ...prev,
                pembayaran: updatedPayments,
                ...(shouldAutoDone ? { status: "DONE PROJECT" } : {}),
              }
            : null
        );
      }
      if (paymentContract && paymentContract.nomorKontrak === targetContract.nomorKontrak) {
        setPaymentContract((prev) =>
          prev
            ? {
                ...prev,
                pembayaran: updatedPayments,
                ...(shouldAutoDone ? { status: "DONE PROJECT" } : {}),
              }
            : null
        );
      }
      if (selectedHistory && selectedHistory.contract.nomorKontrak === targetContract.nomorKontrak) {
        setSelectedHistory((prev) =>
          prev
            ? {
                ...prev,
                contract: {
                  ...prev.contract,
                  pembayaran: updatedPayments,
                  ...(shouldAutoDone ? { status: "DONE PROJECT" } : {}),
                  ...(json.data ? json.data : {}),
                },
              }
            : null
        );
      }

      setPaymentSuccess(
        shouldAutoDone
          ? "Pembayaran berhasil dicatat! Status project otomatis diperbarui menjadi DONE PROJECT (Lunas & Dokumentasi Lengkap)."
          : "Pembayaran berhasil dicatat!"
      );
      setPaymentAmount(0);
      setPaymentNote("");
    } catch (err: any) {
      setPaymentError(err.message || "Gagal menyimpan pembayaran");
    } finally {
      setSavingPayment(false);
    }
  };

  const handleDeletePayment = async (targetContract: Contract, paymentId: string, reason: string = "") => {
    const deletedPayment = (targetContract.pembayaran || []).find((p) => p.id === paymentId);
    if (!deletedPayment) return;

    // Jika dipanggil tanpa reason (dari detail view), tampilkan confirm dialog
    if (!reason && !deletingPaymentId) {
      if (!confirm("Apakah Anda yakin ingin menghapus catatan pembayaran ini?")) return;
    }

    setSavingPayment(true);
    setPaymentError("");

    try {
      const updatedPayments = (targetContract.pembayaran || []).filter(
        (p) => p.id !== paymentId
      );

      // Buat audit entry
      const auditEntry: PembayaranAuditItem = {
        id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        action: "DELETE",
        paymentId,
        tanggal: new Date().toISOString(),
        user: user?.fullName || user?.username || "Admin",
        role: user?.role || "ADMIN",
        oldData: {
          tanggal: deletedPayment.tanggal,
          jumlah: deletedPayment.jumlah,
          keterangan: deletedPayment.keterangan,
        },
        reason: reason.trim() || undefined,
      };

      const existingAudit = targetContract.pembayaranAudit || [];
      const updatedAudit = [auditEntry, ...existingAudit];

      const res = await fetch(
        `/api/contracts/${encodeURIComponent(targetContract.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pembayaran: updatedPayments,
            pembayaranAudit: updatedAudit,
          }),
        }
      );

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menghapus pembayaran");

      const stateUpdate = { pembayaran: updatedPayments, pembayaranAudit: updatedAudit };

      setContracts((prev) =>
        prev.map((c) =>
          c.nomorKontrak === targetContract.nomorKontrak
            ? { ...c, ...stateUpdate }
            : c
        )
      );

      if (selectedDetail && selectedDetail.nomorKontrak === targetContract.nomorKontrak) {
        setSelectedDetail((prev) =>
          prev ? { ...prev, ...stateUpdate } : null
        );
      }
      if (paymentContract && paymentContract.nomorKontrak === targetContract.nomorKontrak) {
        setPaymentContract((prev) =>
          prev ? { ...prev, ...stateUpdate } : null
        );
      }
      if (selectedHistory && selectedHistory.contract.nomorKontrak === targetContract.nomorKontrak) {
        setSelectedHistory((prev) =>
          prev ? { ...prev, contract: { ...prev.contract, ...stateUpdate, ...(json.data || {}) } } : null
        );
      }

      setDeletingPaymentId(null);
      setDeletePaymentReason("");
      setPaymentSuccess("Pembayaran berhasil dihapus.");
    } catch (err: any) {
      setPaymentError(err.message || "Gagal menghapus pembayaran");
    } finally {
      setSavingPayment(false);
    }
  };

  const startEditPayment = (payment: PembayaranItem) => {
    setEditingPayment(payment);
    setEditPaymentDate(payment.tanggal);
    setEditPaymentAmount(payment.jumlah);
    setEditPaymentNote(payment.keterangan || "");
    setEditPaymentReason("");
    setPaymentError("");
    setPaymentSuccess("");
  };

  const handleEditPayment = async (targetContract: Contract) => {
    if (!editingPayment) return;

    if (!editPaymentDate) {
      setPaymentError("Tanggal pembayaran wajib diisi");
      return;
    }
    if (!editPaymentAmount || editPaymentAmount <= 0) {
      setPaymentError("Jumlah pembayaran harus lebih dari Rp 0");
      return;
    }
    if (!editPaymentReason.trim()) {
      setPaymentError("Alasan perubahan wajib diisi");
      return;
    }

    // Validasi: hitung sisa tagihan minus pembayaran yang sedang diedit
    const otherPaymentsTotal = (targetContract.pembayaran || [])
      .filter((p) => p.id !== editingPayment.id)
      .reduce((sum, p) => sum + (Number(p.jumlah) || 0), 0);
    const nominal = Number(targetContract.nominalKontrak) || 0;
    const maxAllowed = nominal - otherPaymentsTotal;

    if (editPaymentAmount > maxAllowed && maxAllowed > 0) {
      setPaymentError(
        `Jumlah pembayaran (${fmtCurrencyWithZero(editPaymentAmount)}) melebihi sisa tagihan (Maks. ${fmtCurrencyWithZero(maxAllowed)})`
      );
      return;
    }

    setSavingPayment(true);
    setPaymentError("");
    setPaymentSuccess("");

    try {
      const updatedPayments = (targetContract.pembayaran || []).map((p) =>
        p.id === editingPayment.id
          ? { ...p, tanggal: editPaymentDate, jumlah: editPaymentAmount, keterangan: editPaymentNote.trim() }
          : p
      );

      // Buat audit entry
      const auditEntry: PembayaranAuditItem = {
        id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        action: "EDIT",
        paymentId: editingPayment.id,
        tanggal: new Date().toISOString(),
        user: user?.fullName || user?.username || "Admin",
        role: user?.role || "ADMIN",
        oldData: {
          tanggal: editingPayment.tanggal,
          jumlah: editingPayment.jumlah,
          keterangan: editingPayment.keterangan,
        },
        newData: {
          tanggal: editPaymentDate,
          jumlah: editPaymentAmount,
          keterangan: editPaymentNote.trim(),
        },
        reason: editPaymentReason.trim(),
      };

      const existingAudit = targetContract.pembayaranAudit || [];
      const updatedAudit = [auditEntry, ...existingAudit];

      // Periksa DONE PROJECT auto-status
      const totalBayar = updatedPayments.reduce((s, p) => s + (Number(p.jumlah) || 0), 0);
      const sisaAfter = Math.max(0, nominal - totalBayar);
      const isLunas = nominal > 0 && sisaAfter <= 0;
      const dokApproved =
        targetContract.dokSales === "Disetujui" ||
        targetContract.dokSales === "Sudah Upload" ||
        targetContract.dokSales === "Proses Verifikasi";
      const shouldAutoDone = isLunas && dokApproved && targetContract.status !== "DONE PROJECT";

      const payload: any = {
        pembayaran: updatedPayments,
        pembayaranAudit: updatedAudit,
      };
      if (shouldAutoDone) {
        payload.status = "DONE PROJECT";
      }

      const res = await fetch(
        `/api/contracts/${encodeURIComponent(targetContract.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan perubahan");

      const stateUpdate = {
        pembayaran: updatedPayments,
        pembayaranAudit: updatedAudit,
        ...(shouldAutoDone ? { status: "DONE PROJECT" } : {}),
      };

      setContracts((prev) =>
        prev.map((c) =>
          c.nomorKontrak === targetContract.nomorKontrak
            ? { ...c, ...stateUpdate }
            : c
        )
      );

      if (selectedDetail && selectedDetail.nomorKontrak === targetContract.nomorKontrak) {
        setSelectedDetail((prev) =>
          prev ? { ...prev, ...stateUpdate } : null
        );
      }
      if (paymentContract && paymentContract.nomorKontrak === targetContract.nomorKontrak) {
        setPaymentContract((prev) =>
          prev ? { ...prev, ...stateUpdate } : null
        );
      }
      if (selectedHistory && selectedHistory.contract.nomorKontrak === targetContract.nomorKontrak) {
        setSelectedHistory((prev) =>
          prev ? { ...prev, contract: { ...prev.contract, ...stateUpdate, ...(json.data || {}) } } : null
        );
      }

      setEditingPayment(null);
      setPaymentSuccess("Pembayaran berhasil diperbarui.");
    } catch (err: any) {
      setPaymentError(err.message || "Gagal menyimpan perubahan");
    } finally {
      setSavingPayment(false);
    }
  };

  // Financial Recording Modal & Form State (untuk Biaya Lainnya & Pajak)
  const [financialModal, setFinancialModal] = useState<{
    contract: Contract;
    kind: FinancialKind;
  } | null>(null);
  const [finDate, setFinDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [finAmount, setFinAmount] = useState<number>(0);
  const [finNote, setFinNote] = useState("");
  const [savingFin, setSavingFin] = useState(false);
  const [finError, setFinError] = useState("");
  const [finSuccess, setFinSuccess] = useState("");

  // Edit Financial Item State
  const [editingFinItem, setEditingFinItem] = useState<PembayaranItem | null>(null);
  const [editFinDate, setEditFinDate] = useState("");
  const [editFinAmount, setEditFinAmount] = useState<number>(0);
  const [editFinNote, setEditFinNote] = useState("");
  const [editFinReason, setEditFinReason] = useState("");

  // Delete Financial Item Reason
  const [deletingFinId, setDeletingFinId] = useState<string | null>(null);
  const [deleteFinReason, setDeleteFinReason] = useState("");
  const [finTab, setFinTab] = useState<"riwayat" | "audit">("riwayat");

  const openFinancialModal = (c: Contract, kind: FinancialKind) => {
    setFinancialModal({ contract: c, kind });
    setFinDate(new Date().toISOString().split("T")[0]);
    setFinAmount(0);
    setFinNote("");
    setFinError("");
    setFinSuccess("");
    setEditingFinItem(null);
    setDeletingFinId(null);
    setDeleteFinReason("");
    setFinTab("riwayat");
  };

  const startEditFinancialItem = (item: PembayaranItem) => {
    setEditingFinItem(item);
    setEditFinDate(item.tanggal);
    setEditFinAmount(item.jumlah);
    setEditFinNote(item.keterangan || "");
    setEditFinReason("");
    setFinError("");
    setFinSuccess("");
  };

  const handleAddFinancialItem = async (targetContract: Contract, kind: FinancialKind) => {
    const cfg = FINANCIAL_KIND_META[kind];
    if (!finDate) {
      setFinError(`Tanggal ${cfg.label.toLowerCase()} wajib diisi`);
      return;
    }
    if (!finAmount || finAmount <= 0) {
      setFinError(`Jumlah ${cfg.label.toLowerCase()} harus lebih dari Rp 0`);
      return;
    }

    setSavingFin(true);
    setFinError("");
    setFinSuccess("");

    try {
      const existingItems = getEffectiveFinancialItems(targetContract, kind);
      const newItem: PembayaranItem = {
        id: `${cfg.idPrefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        tanggal: finDate,
        jumlah: finAmount,
        keterangan: finNote.trim(),
        createdAt: new Date().toISOString(),
        createdBy: user?.fullName || user?.username || "Admin",
      };

      const updatedItems = [...existingItems, newItem];
      const newTotal = updatedItems.reduce((s, item) => s + (Number(item.jumlah) || 0), 0);

      const res = await fetch(
        `/api/contracts/${encodeURIComponent(targetContract.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            [cfg.itemsKey]: updatedItems,
            [cfg.totalKey]: newTotal,
          }),
        }
      );

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Gagal menyimpan ${cfg.label.toLowerCase()}`);

      syncContractState(
        targetContract.nomorKontrak,
        { [cfg.itemsKey]: updatedItems, [cfg.totalKey]: newTotal },
        json.data
      );

      setFinSuccess(`Catatan ${cfg.label.toLowerCase()} berhasil disimpan!`);
      setFinAmount(0);
      setFinNote("");
    } catch (err: any) {
      setFinError(err.message || `Gagal menyimpan ${cfg.label.toLowerCase()}`);
    } finally {
      setSavingFin(false);
    }
  };

  const handleEditFinancialItem = async (targetContract: Contract, kind: FinancialKind) => {
    if (!editingFinItem) return;
    const cfg = FINANCIAL_KIND_META[kind];

    if (!editFinDate) {
      setFinError(`Tanggal ${cfg.label.toLowerCase()} wajib diisi`);
      return;
    }
    if (!editFinAmount || editFinAmount <= 0) {
      setFinError(`Jumlah ${cfg.label.toLowerCase()} harus lebih dari Rp 0`);
      return;
    }
    if (!editFinReason.trim()) {
      setFinError("Alasan perubahan wajib diisi");
      return;
    }

    setSavingFin(true);
    setFinError("");
    setFinSuccess("");

    try {
      const currentItems = getEffectiveFinancialItems(targetContract, kind);
      const updatedItems = currentItems.map((item) =>
        item.id === editingFinItem.id
          ? { ...item, tanggal: editFinDate, jumlah: editFinAmount, keterangan: editFinNote.trim() }
          : item
      );
      const newTotal = updatedItems.reduce((s, item) => s + (Number(item.jumlah) || 0), 0);

      const auditEntry: PembayaranAuditItem = {
        id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        action: "EDIT",
        paymentId: editingFinItem.id,
        tanggal: new Date().toISOString(),
        user: user?.fullName || user?.username || "Admin",
        role: user?.role || "ADMIN",
        oldData: {
          tanggal: editingFinItem.tanggal,
          jumlah: editingFinItem.jumlah,
          keterangan: editingFinItem.keterangan,
        },
        newData: {
          tanggal: editFinDate,
          jumlah: editFinAmount,
          keterangan: editFinNote.trim(),
        },
        reason: editFinReason.trim(),
      };

      const existingAudit = (targetContract[cfg.auditKey] as PembayaranAuditItem[] | undefined) || [];
      const updatedAudit = [auditEntry, ...existingAudit];

      const res = await fetch(
        `/api/contracts/${encodeURIComponent(targetContract.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            [cfg.itemsKey]: updatedItems,
            [cfg.totalKey]: newTotal,
            [cfg.auditKey]: updatedAudit,
          }),
        }
      );

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan perubahan");

      syncContractState(
        targetContract.nomorKontrak,
        {
          [cfg.itemsKey]: updatedItems,
          [cfg.totalKey]: newTotal,
          [cfg.auditKey]: updatedAudit,
        },
        json.data
      );

      setEditingFinItem(null);
      setFinSuccess(`Catatan ${cfg.label.toLowerCase()} berhasil diperbarui.`);
    } catch (err: any) {
      setFinError(err.message || "Gagal menyimpan perubahan");
    } finally {
      setSavingFin(false);
    }
  };

  const handleDeleteFinancialItem = async (
    targetContract: Contract,
    kind: FinancialKind,
    itemId: string,
    reason: string = ""
  ) => {
    const cfg = FINANCIAL_KIND_META[kind];
    const currentItems = getEffectiveFinancialItems(targetContract, kind);
    const deletedItem = currentItems.find((p) => p.id === itemId);
    if (!deletedItem) return;

    if (!reason && !deletingFinId) {
      if (!confirm(`Apakah Anda yakin ingin menghapus catatan ${cfg.label.toLowerCase()} ini?`)) return;
    }

    setSavingFin(true);
    setFinError("");

    try {
      const updatedItems = currentItems.filter((p) => p.id !== itemId);
      const newTotal = updatedItems.reduce((s, item) => s + (Number(item.jumlah) || 0), 0);

      const auditEntry: PembayaranAuditItem = {
        id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        action: "DELETE",
        paymentId: itemId,
        tanggal: new Date().toISOString(),
        user: user?.fullName || user?.username || "Admin",
        role: user?.role || "ADMIN",
        oldData: {
          tanggal: deletedItem.tanggal,
          jumlah: deletedItem.jumlah,
          keterangan: deletedItem.keterangan,
        },
        reason: reason.trim() || undefined,
      };

      const existingAudit = (targetContract[cfg.auditKey] as PembayaranAuditItem[] | undefined) || [];
      const updatedAudit = [auditEntry, ...existingAudit];

      const res = await fetch(
        `/api/contracts/${encodeURIComponent(targetContract.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            [cfg.itemsKey]: updatedItems,
            [cfg.totalKey]: newTotal,
            [cfg.auditKey]: updatedAudit,
          }),
        }
      );

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Gagal menghapus catatan ${cfg.label.toLowerCase()}`);

      syncContractState(
        targetContract.nomorKontrak,
        {
          [cfg.itemsKey]: updatedItems,
          [cfg.totalKey]: newTotal,
          [cfg.auditKey]: updatedAudit,
        },
        json.data
      );

      setDeletingFinId(null);
      setDeleteFinReason("");
      setFinSuccess(`Catatan ${cfg.label.toLowerCase()} berhasil dihapus.`);
    } catch (err: any) {
      setFinError(err.message || `Gagal menghapus catatan ${cfg.label.toLowerCase()}`);
    } finally {
      setSavingFin(false);
    }
  };

  if (sessionLoading || loading) {
    return (
      <div className="flex w-full min-h-[400px] items-center justify-center p-8 text-slate-500 font-medium">
        <div className="flex items-center gap-3 bg-white px-6 py-4 rounded-2xl shadow-sm border border-slate-200">
          <RotateCw className="w-5 h-5 animate-spin text-blue-600" />
          <span>Memuat data project...</span>
        </div>
      </div>
    );
  }

  const startRecordIndex = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endRecordIndex = Math.min(currentPage * pageSize, totalItems);

  return (
    <div className="min-h-screen bg-blue-50/50 p-4 md:p-6 lg:p-8 space-y-6">
      {/* ─── Top Header Bar ─── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
            {perusahaanQuery ? `Data Kontrak — ${perusahaanQuery}` : "Data Kontrak"}
          </h1>
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-blue-100/80 text-blue-700 border border-blue-200/60 shadow-xs">
            {totalItems} data
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportExcel}
            disabled={exporting || sortedContracts.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-xs transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            title="Ekspor ke Excel"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{exporting ? "Mengekspor..." : "Ekspor Excel"}</span>
          </button>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50/50 shadow-xs transition-all active:scale-95 disabled:opacity-50"
            title="Segarkan Data"
          >
            <RotateCw className={`w-4 h-4 ${refreshing ? "animate-spin text-blue-600" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 p-4 text-rose-600 text-sm font-semibold border border-rose-200 shadow-xs flex items-center gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ─── Filter Section Card ─── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 md:p-6 space-y-4">
        {/* Row 1: Search + Date Range */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Search Input */}
          <div className="md:col-span-6 lg:col-span-8">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
              PENCARIAN
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
              <input
                type="text"
                placeholder="Cari instansi, no kontrak, marketing..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm("")}
                  className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 p-0.5"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Tanggal Dari */}
          <div className="md:col-span-3 lg:col-span-2">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
              TANGGAL KONTRAK DARI
            </label>
            <div className="relative">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-xs md:text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>
          </div>

          {/* Tanggal Sampai */}
          <div className="md:col-span-3 lg:col-span-2">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
              TANGGAL KONTRAK SAMPAI
            </label>
            <div className="relative">
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-xs md:text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>
          </div>
        </div>

        {/* Row 2: Dropdowns & Reset */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 pt-1 items-end">
          {/* Marketing */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
              MARKETING
            </label>
            <select
              value={filterMarketing}
              onChange={(e) => {
                setFilterMarketing(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            >
              <option value="Semua">Semua</option>
              {uniqueMarketing.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* Bendera */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
              BENDERA
            </label>
            <select
              value={filterBendera}
              onChange={(e) => {
                setFilterBendera(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            >
              <option value="Semua">Semua</option>
              {uniqueBendera.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          {/* PIC */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
              PIC
            </label>
            <select
              value={filterPic}
              onChange={(e) => {
                setFilterPic(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            >
              <option value="Semua">Semua</option>
              {uniquePic.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {/* Status */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
              STATUS
            </label>
            <select
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            >
              <option value="Semua">Semua</option>
              {uniqueStatus.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* Dok. Sales */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
              DOK. SALES
            </label>
            <select
              value={filterDokSales}
              onChange={(e) => {
                setFilterDokSales(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            >
              <option value="Semua">Semua</option>
              {uniqueDokSales.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Sisa Penagihan */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block whitespace-nowrap">
              SISA PENAGIHAN
            </label>
            <select
              value={filterSisaPenagihan}
              onChange={(e) => {
                setFilterSisaPenagihan(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            >
              <option value="Semua">Semua</option>
              <option value="Ada Sisa">Ada Sisa</option>
              <option value="Lunas">Lunas</option>
              <option value="Belum Ada Nominal">Belum Ada Nominal</option>
            </select>
          </div>

          {/* Sisa Penagihan Pajak */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block whitespace-nowrap">
              SISA PENAGIHAN PAJAK
            </label>
            <select
              value={filterSisaPajak}
              onChange={(e) => {
                setFilterSisaPajak(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            >
              <option value="Semua">Semua</option>
              <option value="Ada Sisa Pajak">Ada Sisa Pajak</option>
              <option value="Pajak Selesai">Pajak Selesai</option>
              <option value="Tanpa Pajak">Tanpa Pajak</option>
            </select>
          </div>

          {/* Reset Filter Button */}
          <div>
            <button
              onClick={handleResetFilter}
              className="w-full py-2 px-3 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition-all shadow-2xs hover:border-slate-300 active:scale-[0.98]"
            >
              Reset Filter
            </button>
          </div>
        </div>
      </div>

      {/* ─── Table Section Card ─── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs md:text-sm">
            <thead className="bg-slate-50/90 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3.5 px-3 text-center font-bold text-[11px] tracking-wider uppercase w-12 text-slate-400">
                  NO
                </th>
                <th
                  onClick={() => handleSort("marketing")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>MARKETING</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("bendera")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>BENDERA</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("instansi")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>INSTANSI</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("nomorKontrak")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>NO KONTRAK/SPK</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("tanggalKontrak")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none whitespace-nowrap"
                >
                  <div className="flex items-center gap-1.5">
                    <span>TGL KONTRAK</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("nominalKontrak")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none whitespace-nowrap"
                >
                  <div className="flex items-center gap-1.5">
                    <span>NILAI PENGADAAN</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("biayaLainnya")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none whitespace-nowrap text-right"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>BIAYA LAINNYA</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("pajak")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none whitespace-nowrap text-right"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>PAJAK</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("statusBuktiPotong")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none whitespace-nowrap text-center"
                >
                  <div className="flex items-center justify-center gap-1.5">
                    <span>BUKTI POTONG PAJAK</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("terbayar")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none whitespace-nowrap text-right"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>TERBAYAR</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("sisa")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none whitespace-nowrap text-right"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>SISA TAGIHAN</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("pic")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>PIC</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("dokSales")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>DOK. SALES</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("status")}
                  className="py-3.5 px-3.5 font-bold text-[11px] tracking-wider uppercase cursor-pointer hover:text-blue-600 transition-colors select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <span>STATUS</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th className="py-3.5 px-3 text-center font-bold text-[11px] tracking-wider uppercase w-20 text-slate-400 whitespace-nowrap">
                  AKSI
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedContracts.length === 0 ? (
                <tr>
                  <td
                    colSpan={16}
                    className="py-16 text-center text-slate-400 font-medium"
                  >
                    <div className="flex flex-col items-center justify-center gap-2">
                      <FileText className="w-8 h-8 text-slate-300" />
                      <span>Tidak ada data kontrak yang sesuai filter.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedContracts.map((c, idx) => {
                  const rowNumber =
                    (currentPage - 1) * pageSize + idx + 1;
                  const statusVal = c.status || "PENAGIHAN";
                  const dokVal = c.dokSales || "—";
                  const totalTerbayar = getTotalTerbayar(c);
                  const sisa = getSisaTagihan(c);

                  return (
                    <tr
                      key={c.nomorKontrak || idx}
                      className="hover:bg-blue-50/40 transition-colors group"
                    >
                      {/* NO */}
                      <td
                        onClick={() => openColumnHistory(c, undefined, "Semua Kolom")}
                        className="py-4 px-3 text-center text-xs font-semibold text-slate-400 cursor-pointer hover:bg-blue-100/50 hover:text-blue-600 transition-colors"
                        title="Klik untuk melihat riwayat perubahan data kontrak"
                      >
                        {rowNumber}
                      </td>

                      {/* MARKETING */}
                      <td
                        onClick={() => openColumnHistory(c, "marketing", "Marketing / Sales")}
                        className="py-4 px-3.5 font-semibold text-slate-800 cursor-pointer hover:bg-blue-100/50 hover:text-blue-600 transition-colors"
                        title="Klik untuk melihat riwayat perubahan Marketing"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span>{c.marketing || "—"}</span>
                          <History className="w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </td>

                      {/* BENDERA */}
                      <td
                        onClick={() => openColumnHistory(c, "bendera", "Bendera / PT")}
                        className="py-4 px-3.5 text-slate-600 font-medium cursor-pointer hover:bg-blue-100/50 hover:text-blue-600 transition-colors"
                        title="Klik untuk melihat riwayat perubahan Bendera"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span>{c.bendera || "—"}</span>
                          <History className="w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </td>

                      {/* INSTANSI */}
                      <td
                        onClick={() => openColumnHistory(c, "instansi", "Instansi")}
                        className="py-4 px-3.5 font-semibold text-slate-900 max-w-xs truncate cursor-pointer hover:bg-blue-100/50 hover:text-blue-600 transition-colors"
                        title={`Klik untuk melihat riwayat perubahan Instansi: ${c.instansi || ""}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate">{c.instansi || "—"}</span>
                          <History className="w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
                        </div>
                      </td>

                      {/* NO KONTRAK */}
                      <td
                        onClick={() => openColumnHistory(c, "nomorKontrak", "No. Kontrak / SPK")}
                        className="py-4 px-3.5 font-mono text-xs text-slate-700 whitespace-nowrap cursor-pointer hover:bg-blue-100/50 hover:text-blue-600 transition-colors"
                        title="Klik untuk melihat riwayat perubahan No. Kontrak"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span>{c.nomorKontrak || "—"}</span>
                          <History className="w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </td>

                      {/* TGL KONTRAK */}
                      <td
                        onClick={() => openColumnHistory(c, "tanggalKontrak", "Tanggal Kontrak")}
                        className="py-4 px-3.5 text-slate-600 whitespace-nowrap cursor-pointer hover:bg-blue-100/50 hover:text-blue-600 transition-colors"
                        title="Klik untuk melihat riwayat perubahan Tanggal Kontrak"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span>{fmtDate(c.tanggalKontrak)}</span>
                          <History className="w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </td>

                      {/* NILAI PENGADAAN */}
                      <td
                        onClick={() => openColumnHistory(c, "nominalKontrak", "Nilai Pengadaan")}
                        className="py-4 px-3.5 font-bold text-slate-800 whitespace-nowrap cursor-pointer hover:bg-blue-100/50 hover:text-blue-600 transition-colors"
                        title="Klik untuk melihat riwayat perubahan Nilai Pengadaan"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span>{fmtCurrency(c.nominalKontrak)}</span>
                          <History className="w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </td>

                      {/* BIAYA LAINNYA & PAJAK (Pencatatan Bertahap seperti Pembayaran) */}
                      {(["biayaLainnya", "pajak"] as const).map((finKind) => {
                        const cfg = FINANCIAL_KIND_META[finKind];
                        const items = getEffectiveFinancialItems(c, finKind);
                        const totalVal = getTotalFinancial(c, finKind);
                        const textColor =
                          finKind === "biayaLainnya" ? "text-indigo-700" : "text-violet-700";
                        const btnColor =
                          finKind === "biayaLainnya"
                            ? "border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-600 hover:text-white"
                            : "border-violet-200 bg-violet-50/70 text-violet-700 hover:bg-violet-600 hover:text-white";

                        return (
                          <td
                            key={finKind}
                            onClick={() => openColumnHistory(c, finKind, cfg.label)}
                            className="py-3.5 px-3.5 text-right whitespace-nowrap cursor-pointer hover:bg-blue-100/50 transition-colors"
                            title={`Klik untuk melihat riwayat perubahan ${cfg.label}`}
                          >
                            <div className="flex items-center justify-end gap-2">
                              <div>
                                <div className={`font-bold ${totalVal > 0 ? textColor : "text-slate-400"}`}>
                                  {fmtCurrency(totalVal)}
                                </div>
                                {items.length > 0 && (
                                  <span className="text-[10px] text-slate-400 font-medium block">
                                    {items.length}x catat
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openFinancialModal(c, finKind);
                                }}
                                className={`p-1.5 rounded-lg border transition-all shadow-2xs active:scale-90 ${btnColor}`}
                                title={`Catat & Lihat Rincian ${cfg.label}`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        );
                      })}

                      {/* BUKTI POTONG PAJAK */}
                      <td
                        onClick={() => openColumnHistory(c, "statusBuktiPotong", "Bukti Potong Pajak")}
                        className="py-4 px-3.5 text-center whitespace-nowrap cursor-pointer hover:bg-blue-100/50 transition-colors"
                        title="Klik untuk melihat riwayat perubahan Bukti Potong Pajak"
                      >
                        {getTotalFinancial(c, "pajak") > 0 ? (
                          <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleToggleBuktiPotong(c)}
                              disabled={savingInlineField === `${c.nomorKontrak}_statusBuktiPotong`}
                              className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all inline-flex items-center gap-1.5 shadow-2xs hover:scale-105 active:scale-95 cursor-pointer ${
                                (c.statusBuktiPotong || "Belum Diterima") === "Sudah Diterima"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                  : "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
                              }`}
                              title="Klik untuk mengubah status Bukti Potong Pajak"
                            >
                              {savingInlineField === `${c.nomorKontrak}_statusBuktiPotong` ? (
                                <Loader2 className="w-3 h-3 animate-spin text-slate-500" />
                              ) : (c.statusBuktiPotong || "Belum Diterima") === "Sudah Diterima" ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Clock className="w-3.5 h-3.5 text-amber-500" />
                              )}
                              <span>{c.statusBuktiPotong || "Belum Diterima"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openColumnHistory(c, "statusBuktiPotong", "Bukti Potong Pajak");
                              }}
                              className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                              title="Lihat riwayat perubahan Bukti Potong Pajak"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-xs font-mono">—</span>
                        )}
                      </td>

                      {/* TERBAYAR */}
                      <td
                        onClick={() => openColumnHistory(c, "pembayaran", "Pembayaran Terbayar")}
                        className="py-4 px-3.5 text-right whitespace-nowrap cursor-pointer hover:bg-blue-100/50 transition-colors"
                        title="Klik untuk melihat riwayat pembayaran"
                      >
                        <div className="font-bold text-emerald-700">
                          {fmtCurrency(totalTerbayar)}
                        </div>
                        {c.pembayaran && c.pembayaran.length > 0 && (
                          <span className="text-[10px] text-slate-400 font-medium block">
                            {c.pembayaran.length}x bayar
                          </span>
                        )}
                      </td>

                      {/* SISA TAGIHAN */}
                      <td
                        onClick={() => openColumnHistory(c, "pembayaran", "Sisa Tagihan")}
                        className="py-4 px-3.5 text-right whitespace-nowrap cursor-pointer hover:bg-blue-100/50 transition-colors"
                        title="Klik untuk melihat riwayat pembayaran & sisa tagihan"
                      >
                        {sisa <= 0 && (c.nominalKontrak || 0) > 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Lunas
                          </span>
                        ) : (
                          <div className={`font-bold ${sisa > 0 ? "text-rose-600" : "text-slate-700"}`}>
                            {fmtCurrency(sisa)}
                          </div>
                        )}
                      </td>

                      {/* PIC */}
                      <td
                        onClick={() => openColumnHistory(c, "pic", "PIC Admin")}
                        className="py-4 px-3.5 text-slate-700 uppercase font-semibold text-xs cursor-pointer hover:bg-blue-100/50 hover:text-blue-600 transition-colors"
                        title="Klik untuk melihat riwayat perubahan PIC"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span>{c.pic || "—"}</span>
                          <History className="w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </td>

                      {/* DOK. SALES */}
                      <td
                        onClick={() => openColumnHistory(c, "dokSales", "Dokumen Sales")}
                        className="py-4 px-3.5 whitespace-nowrap cursor-pointer hover:bg-blue-100/50 transition-colors"
                        title="Klik untuk melihat riwayat perubahan Dokumen Sales"
                      >
                        {dokVal === "Disetujui" || dokVal === "Sudah Upload" ? (
                          <span className="text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full text-xs font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            {dokVal === "Disetujui" ? "Disetujui" : "Sudah Upload"}
                          </span>
                        ) : dokVal === "Ditolak" ? (
                          <span
                            className="text-rose-700 bg-rose-50 border border-rose-200/80 px-2.5 py-0.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-help"
                            title={c.alasanPenolakan || c.dokVerifikasi?.alasanPenolakan ? `Alasan: ${c.alasanPenolakan || c.dokVerifikasi?.alasanPenolakan}` : "Dokumentasi ditolak"}
                          >
                            <XCircle className="w-3.5 h-3.5 text-rose-600" />
                            Ditolak
                          </span>
                        ) : dokVal === "Proses Verifikasi" ? (
                          <span className="text-amber-700 bg-amber-50 border border-amber-200/80 px-2.5 py-0.5 rounded-full text-xs font-semibold inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-amber-500" />
                            Proses Verifikasi
                          </span>
                        ) : (
                          <span className="text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full text-xs font-medium inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            Belum Upload
                          </span>
                        )}
                      </td>

                      {/* STATUS */}
                      <td
                        onClick={() => openColumnHistory(c, "status", "Status Project")}
                        className="py-4 px-3.5 whitespace-nowrap cursor-pointer hover:bg-blue-100/50 transition-colors"
                        title="Klik untuk melihat riwayat perubahan Status Project"
                      >
                        <div className="flex flex-col items-start gap-1">
                          {statusVal === "DONE PROJECT" ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-600 border border-emerald-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                              DONE PROJECT
                            </span>
                          ) : statusVal === "PENAGIHAN" ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                              PENAGIHAN
                            </span>
                          ) : statusVal === "CANCEL" ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-600 border border-rose-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                              CANCEL
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-50 text-slate-500 border border-slate-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                              {statusVal}
                            </span>
                          )}

                          {/* Usulan Otomatis jika status saat ini berbeda dengan rekomendasi sistem */}
                          {(() => {
                            const suggestion = getSuggestedProjectStatus(c);
                            if (suggestion.isMatch) return null;
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleApplySuggestedStatus(c, suggestion.status);
                                }}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border transition-all inline-flex items-center gap-1 shadow-2xs hover:scale-105 active:scale-95 ${
                                  suggestion.status === "DONE PROJECT"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100"
                                    : suggestion.status === "PENDING"
                                      ? "bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100"
                                      : "bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100"
                                }`}
                                title={`Usulan Otomatis: ${suggestion.status} (${suggestion.reason}) — Klik untuk terapkan langsung`}
                              >
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>Saran: {suggestion.status}</span>
                              </button>
                            );
                          })()}
                        </div>
                      </td>

                      {/* AKSI BUTTONS */}
                      <td className="py-4 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openColumnHistory(c);
                            }}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-300 transition-all shadow-2xs active:scale-90"
                            title="Lihat Riwayat Perubahan Kontrak"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDetail(c);
                            }}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-300 transition-all shadow-2xs active:scale-90"
                            title="Lihat Detail Lengkap Project"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openPaymentModal(c);
                            }}
                            className="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white transition-all shadow-2xs active:scale-90"
                            title="Catat & Lihat Pembayaran"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(c);
                            }}
                            className="p-1.5 rounded-lg border border-blue-200 bg-blue-50/50 text-blue-600 hover:bg-blue-600 hover:text-white transition-all shadow-2xs active:scale-90"
                            title="Ubah Status / Finansial Project"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ─── Pagination Footer ─── */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-5 py-4 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span>Baris per halaman:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>

          <div className="flex items-center gap-4">
            <span className="font-medium text-slate-600">
              {startRecordIndex}–{endRecordIndex} / {totalItems}
            </span>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none transition-all"
                title="Halaman Sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {/* Page Number Buttons */}
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum = i + 1;
                if (totalPages > 5 && currentPage > 3) {
                  pageNum = currentPage - 3 + i;
                  if (pageNum > totalPages) pageNum = totalPages - (4 - i);
                }
                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-7 h-7 rounded-lg text-xs font-bold transition-all ${
                      currentPage === pageNum
                        ? "bg-blue-600 text-white shadow-xs"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}

              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none transition-all"
                title="Halaman Selanjutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ─── Modal Riwayat Perubahan Kolom / Kontrak ─── */}
      {selectedHistory && (() => {
        const contract = selectedHistory.contract;
        const historyList = contract.history || [];
        const auditList = contract.pembayaranAudit || [];
        const biayaAuditList = contract.biayaLainnyaAudit || [];
        const pajakAuditList = contract.pajakAudit || [];

        // Definisi standar kolom tabel data project dengan matcher dan format nilai terkini
        const STANDARD_COLUMN_FILTERS: {
          key: string;
          label: string;
          matcher: (field: string) => boolean;
          getCurrentValue: (contract: Contract) => string;
        }[] = [
          {
            key: "nomorKontrak",
            label: "No Kontrak",
            matcher: (f) => f === "nomorKontrak" || f === "namaPengadaan",
            getCurrentValue: (c) => c.nomorKontrak || "—",
          },
          {
            key: "instansi",
            label: "Instansi",
            matcher: (f) => f === "instansi",
            getCurrentValue: (c) => c.instansi || "—",
          },
          {
            key: "marketing",
            label: "Marketing",
            matcher: (f) => f === "marketing",
            getCurrentValue: (c) => c.marketing || "—",
          },
          {
            key: "bendera",
            label: "Bendera / PT",
            matcher: (f) => f === "bendera" || f === "perusahaan",
            getCurrentValue: (c) => c.bendera || c.perusahaan || "—",
          },
          {
            key: "tanggalKontrak",
            label: "Tgl Kontrak",
            matcher: (f) =>
              f === "tanggalKontrak" ||
              f === "tanggalBerakhirKontrak" ||
              f === "tanggalPenyerahan",
            getCurrentValue: (c) => fmtDate(c.tanggalKontrak) || "—",
          },
          {
            key: "nominalKontrak",
            label: "Nilai Pengadaan",
            matcher: (f) => f === "nominalKontrak",
            getCurrentValue: (c) => fmtCurrencyWithZero(c.nominalKontrak || 0),
          },
          {
            key: "biayaLainnya",
            label: "Biaya Lainnya",
            matcher: (f) => f === "biayaLainnya",
            getCurrentValue: (c) => fmtCurrencyWithZero(getTotalFinancial(c, "biayaLainnya")),
          },
          {
            key: "pajak",
            label: "Pajak",
            matcher: (f) => f === "pajak",
            getCurrentValue: (c) => fmtCurrencyWithZero(getTotalFinancial(c, "pajak")),
          },
          {
            key: "statusBuktiPotong",
            label: "Bukti Potong Pajak",
            matcher: (f) => f === "statusBuktiPotong",
            getCurrentValue: (c) =>
              getTotalFinancial(c, "pajak") > 0 ? c.statusBuktiPotong || "Belum Diterima" : "—",
          },
          {
            key: "pembayaran",
            label: "Pembayaran",
            matcher: (f) => f === "pembayaran",
            getCurrentValue: (c) =>
              `Terbayar: ${fmtCurrencyWithZero(getTotalTerbayar(c))} (Sisa: ${fmtCurrencyWithZero(
                Math.max(0, getSisaTagihan(c))
              )})`,
          },
          {
            key: "pic",
            label: "PIC Admin",
            matcher: (f) => f === "pic",
            getCurrentValue: (c) => c.pic || "—",
          },
          {
            key: "dokSales",
            label: "Dok Sales",
            matcher: (f) => f === "dokSales",
            getCurrentValue: (c) => c.dokSales || "—",
          },
          {
            key: "status",
            label: "Status Project",
            matcher: (f) => f === "status" || f === "alasanPenolakan",
            getCurrentValue: (c) => c.status || "—",
          },
        ];

        // Kumpulkan field ekstra bila ada field riwayat lain di luar 12 kolom standar
        const extraFieldsSet = new Set<string>();
        historyList.forEach((entry) => {
          (entry.changes || []).forEach((ch) => {
            if (
              ch.field &&
              !STANDARD_COLUMN_FILTERS.some((col) => col.matcher(ch.field))
            ) {
              extraFieldsSet.add(ch.field);
            }
          });
        });

        const extraColumns = Array.from(extraFieldsSet).map((f) => ({
          key: f,
          label: f.charAt(0).toUpperCase() + f.slice(1),
          matcher: (x: string) => x === f,
          getCurrentValue: (c: Contract) =>
            (c as any)[f] !== undefined && (c as any)[f] !== null ? String((c as any)[f]) : "—",
        }));

        const allColumns = [...STANDARD_COLUMN_FILTERS, ...extraColumns];

        // Hitung total perubahan per kolom untuk badge filter
        const tabWithCounts = allColumns.map((col) => {
          let count = 0;
          historyList.forEach((entry) => {
            (entry.changes || []).forEach((ch) => {
              if (col.matcher(ch.field)) count++;
            });
          });
          if (col.key === "pembayaran") {
            count += auditList.length;
          } else if (col.key === "biayaLainnya") {
            count += biayaAuditList.length;
          } else if (col.key === "pajak") {
            count += pajakAuditList.length;
          }
          return { ...col, count };
        });

        const totalHistoryChanges =
          historyList.reduce(
            (acc, entry) => acc + (entry.changes ? entry.changes.length : 1),
            0
          ) +
          auditList.length +
          biayaAuditList.length +
          pajakAuditList.length;

        const isAll = activeHistoryFilter === "ALL" || !activeHistoryFilter;
        const activeCol = tabWithCounts.find((col) => col.key === activeHistoryFilter);

        const filteredHistory = isAll
          ? historyList
          : historyList.filter((entry) =>
              (entry.changes || []).some((ch) =>
                activeCol ? activeCol.matcher(ch.field) : ch.field === activeHistoryFilter
              )
            );

        const visibleAuditGroups = [
          {
            key: "pembayaran",
            title: `Log Audit Pembayaran Masuk (${auditList.length})`,
            tagPrefix: "PEMBAYARAN",
            items: auditList,
          },
          {
            key: "biayaLainnya",
            title: `Log Audit Biaya Lainnya (${biayaAuditList.length})`,
            tagPrefix: "BIAYA LAINNYA",
            items: biayaAuditList,
          },
          {
            key: "pajak",
            title: `Log Audit Pajak (${pajakAuditList.length})`,
            tagPrefix: "PAJAK",
            items: pajakAuditList,
          },
        ].filter((grp) => (isAll || activeHistoryFilter === grp.key) && grp.items.length > 0);

        const activeFilterLabel =
          activeHistoryFilter === "ALL"
            ? "Semua Kolom"
            : activeCol?.label ||
              selectedHistory.focusedLabel ||
              activeHistoryFilter;

        const hasAnyHistory = filteredHistory.length > 0 || visibleAuditGroups.length > 0;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              {/* Modal Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80 flex-shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-sm shadow-blue-500/20 flex-shrink-0">
                    <History className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                      <span>Riwayat Perubahan Data</span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full font-extrabold bg-blue-100 text-blue-700 border border-blue-200">
                        {activeFilterLabel}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5 truncate max-w-md">
                      {contract.nomorKontrak} {contract.instansi ? `• ${contract.instansi}` : ""}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedHistory(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                  title="Tutup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Sub-header Filter Tabs per Kolom */}
              <div className="px-5 py-3 bg-slate-50/80 border-b border-slate-200/80 flex items-center gap-1.5 overflow-x-auto text-xs flex-shrink-0">
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1 whitespace-nowrap">
                  <Filter className="w-3 h-3 text-slate-400" />
                  <span>Kolom:</span>
                </div>

                {/* Tombol Semua Kolom */}
                <button
                  type="button"
                  onClick={() => setActiveHistoryFilter("ALL")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
                    activeHistoryFilter === "ALL"
                      ? "bg-blue-600 text-white shadow-xs"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300"
                  }`}
                >
                  <span>Semua Kolom</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                      activeHistoryFilter === "ALL"
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {totalHistoryChanges}
                  </span>
                </button>

                {/* Tab untuk Setiap Kolom Tabel */}
                {tabWithCounts.map((col) => {
                  const isCurrent = activeHistoryFilter === col.key;
                  const hasChanges = col.count > 0;

                  return (
                    <button
                      key={col.key}
                      type="button"
                      onClick={() => setActiveHistoryFilter(col.key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
                        isCurrent
                          ? "bg-blue-600 text-white shadow-xs"
                          : hasChanges
                          ? "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300"
                          : "bg-slate-50/80 border border-slate-200/60 text-slate-400 hover:text-slate-600 hover:bg-white"
                      }`}
                    >
                      <span>{col.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                          isCurrent
                            ? "bg-white/20 text-white"
                            : hasChanges
                            ? "bg-blue-100 text-blue-700"
                            : "bg-slate-200/60 text-slate-400"
                        }`}
                      >
                        {col.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Modal Body: Timeline Perubahan */}
              <div className="overflow-y-auto p-6 space-y-4 flex-1 text-xs">
                {!hasAnyHistory ? (
                  <div className="text-center py-12 px-4 rounded-2xl bg-slate-50/70 border border-dashed border-slate-200">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
                      <Clock className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-bold text-slate-800">
                      Belum Ada Riwayat Perubahan untuk {activeFilterLabel}
                    </p>
                    {activeCol?.getCurrentValue && (
                      <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 shadow-2xs text-xs">
                        <span className="text-slate-400 font-medium">Nilai Saat Ini:</span>
                        <span className="font-bold text-slate-800 font-mono">
                          {activeCol.getCurrentValue(contract)}
                        </span>
                      </div>
                    )}
                    <p className="text-xs text-slate-400 mt-2 max-w-sm mx-auto">
                      Setiap kali nilai pada kolom ini diubah dan disimpan, catatan perubahannya akan otomatis terekam secara realtime di sini.
                    </p>
                    {activeHistoryFilter !== "ALL" && (
                      <button
                        type="button"
                        onClick={() => setActiveHistoryFilter("ALL")}
                        className="mt-4 px-3.5 py-1.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 font-bold hover:bg-blue-100 transition-colors shadow-2xs"
                      >
                        Tampilkan Semua Riwayat Kontrak ({totalHistoryChanges})
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {/* Riwayat dari array history kontrak */}
                    {filteredHistory.map((entry, idx) => {
                      const displayedChanges =
                        isAll
                          ? entry.changes || []
                          : (entry.changes || []).filter((c) =>
                              activeCol ? activeCol.matcher(c.field) : c.field === activeHistoryFilter
                            );

                      const meta =
                        HISTORY_ACTION_META[entry.action ?? ""] ?? HISTORY_ACTION_META.UPDATE;

                      return (
                        <div
                          key={entry.id || idx}
                          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-slate-300 transition-all space-y-3"
                        >
                          {/* Entry Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center text-xs font-bold">
                                {entry.by ? entry.by.charAt(0).toUpperCase() : "A"}
                              </div>
                              <div>
                                <span className="font-bold text-slate-800">
                                  {entry.by || "Admin"}
                                </span>
                                {entry.role && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">
                                    {entry.role}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${meta.cls}`}
                              >
                                {meta.label}
                              </span>
                              <span className="text-[11px] text-slate-400 font-medium flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {fmtDateTime(entry.at)}
                              </span>
                            </div>
                          </div>

                          {/* Changes List */}
                          {displayedChanges.length > 0 ? (
                            <div className="space-y-2">
                              {displayedChanges.map((ch, cIdx) => (
                                <div
                                  key={cIdx}
                                  className="bg-slate-50/80 rounded-xl p-2.5 text-xs grid grid-cols-1 sm:grid-cols-[130px_1fr_auto_1fr] gap-2 items-center border border-slate-100"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const match = allColumns.find((t) => t.matcher(ch.field));
                                      if (match) setActiveHistoryFilter(match.key);
                                      else setActiveHistoryFilter(ch.field);
                                    }}
                                    className="font-bold text-slate-700 hover:text-blue-600 transition-colors text-left truncate cursor-pointer"
                                    title={`Klik untuk filter kolom ${ch.label || ch.field}`}
                                  >
                                    {ch.label || ch.field}
                                  </button>
                                  <span
                                    className="text-rose-600 line-through bg-rose-50/70 px-2 py-1 rounded-lg border border-rose-100 truncate font-mono text-[11px]"
                                    title={ch.oldValue}
                                  >
                                    {ch.oldValue || "—"}
                                  </span>
                                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 hidden sm:block mx-auto flex-shrink-0" />
                                  <span
                                    className="text-emerald-700 font-bold bg-emerald-50/70 px-2 py-1 rounded-lg border border-emerald-100 truncate font-mono text-[11px]"
                                    title={ch.newValue}
                                  >
                                    {ch.newValue || "—"}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-slate-400 italic">
                              {entry.action === "CREATE"
                                ? "Data awal kontrak dibuat."
                                : "Aktivitas tercatat pada riwayat perubahan."}
                            </p>
                          )}
                        </div>
                      );
                    })}

                    {/* Audit Events (Pembayaran, Biaya Lainnya, Pajak) jika relevan */}
                    {visibleAuditGroups.map((grp) => (
                      <div key={grp.key} className="space-y-2.5 pt-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          {grp.title}
                        </span>
                        {grp.items.map((audit) => (
                          <div
                            key={audit.id}
                            className={`p-3 rounded-2xl border ${
                              audit.action === "DELETE"
                                ? "bg-rose-50/40 border-rose-100"
                                : "bg-amber-50/40 border-amber-100"
                            }`}
                          >
                            <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 mb-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    audit.action === "DELETE"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-amber-100 text-amber-700"
                                  }`}
                                >
                                  {grp.tagPrefix} {audit.action === "DELETE" ? "DIHAPUS" : "DIEDIT"}
                                </span>
                                <span className="font-bold text-slate-700">{audit.user}</span>
                              </div>
                              <span className="text-[10px] text-slate-400 font-medium">
                                {fmtDateTime(audit.tanggal)}
                              </span>
                            </div>
                            <div className="text-[11px] space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-slate-500 w-16">Sebelum:</span>
                                <span className="font-semibold text-slate-700">
                                  {fmtDate(audit.oldData.tanggal)} — {fmtCurrencyWithZero(audit.oldData.jumlah)}{" "}
                                  {audit.oldData.keterangan ? `(${audit.oldData.keterangan})` : ""}
                                </span>
                              </div>
                              {audit.newData && (
                                <div className="flex items-center gap-2">
                                  <span className="text-slate-500 w-16">Sesudah:</span>
                                  <span className="font-bold text-emerald-700">
                                    {fmtDate(audit.newData.tanggal)} — {fmtCurrencyWithZero(audit.newData.jumlah)}{" "}
                                    {audit.newData.keterangan ? `(${audit.newData.keterangan})` : ""}
                                  </span>
                                </div>
                              )}
                              {audit.reason && (
                                <div className="text-slate-600 italic pt-0.5">
                                  Alasan: {audit.reason}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 bg-slate-50/80 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const c = contract;
                    setSelectedHistory(null);
                    setSelectedDetail(c);
                  }}
                  className="px-4 py-2 border border-slate-200 bg-white hover:bg-blue-50 hover:text-blue-600 text-slate-700 font-bold rounded-xl text-xs transition-colors flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Buka Detail Lengkap Proyek</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedHistory(null)}
                  className="px-5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── Modal Edit Status ─── */}
      {editingContract && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Ubah Status
                </h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  {editingContract.nomorKontrak}
                </p>
              </div>
              <button
                onClick={() => setEditingContract(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 text-xs md:text-sm">
              {/* Instansi Info Summary */}
              <div className="bg-blue-50/60 rounded-xl p-3 border border-blue-100 space-y-1">
                <div className="font-bold text-blue-900 text-xs">
                  {editingContract.instansi || "—"}
                </div>
                <div className="text-slate-600 text-xs truncate">
                  {editingContract.namaPengadaan || "—"}
                </div>
                <div className="text-slate-700 font-bold text-xs pt-0.5">
                  Nilai: {fmtCurrency(editingContract.nominalKontrak)}
                </div>
              </div>

              {/* Usulan Otomatis Status Sistem */}
              {(() => {
                const suggestion = getSuggestedProjectStatus(editingContract);
                const isSelected = editStatus === suggestion.status;
                return (
                  <div
                    className={`p-3.5 rounded-xl border space-y-1.5 transition-all ${
                      suggestion.status === "DONE PROJECT"
                        ? "bg-emerald-50/90 border-emerald-200"
                        : suggestion.status === "PENDING"
                          ? "bg-amber-50/90 border-amber-200"
                          : "bg-blue-50/90 border-blue-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                        <Sparkles
                          className={`w-3.5 h-3.5 ${
                            suggestion.status === "DONE PROJECT"
                              ? "text-emerald-600"
                              : suggestion.status === "PENDING"
                                ? "text-amber-600"
                                : "text-blue-600"
                          }`}
                        />
                        <span>Usulan Otomatis Sistem</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black tracking-wide ${
                          suggestion.status === "DONE PROJECT"
                            ? "bg-emerald-600 text-white"
                            : suggestion.status === "PENDING"
                              ? "bg-amber-500 text-white"
                              : "bg-blue-600 text-white"
                        }`}
                      >
                        {suggestion.status}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-600 leading-snug">
                      {suggestion.reason}
                    </p>

                    {!isSelected ? (
                      <button
                        type="button"
                        onClick={() => setEditStatus(suggestion.status)}
                        className="mt-1 text-xs font-bold text-blue-700 hover:text-blue-900 bg-white hover:bg-blue-50 border border-blue-300 rounded-lg px-2.5 py-1 transition-all inline-flex items-center gap-1.5 shadow-2xs"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                        <span>Terapkan Usulan ({suggestion.status})</span>
                      </button>
                    ) : (
                      <div className="mt-1 text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Status yang dipilih sudah sesuai usulan sistem</span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Status Select */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Pilih Status Project Baru
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                >
                  <option value="PENAGIHAN">PENAGIHAN</option>
                  <option value="DONE PROJECT">DONE PROJECT</option>
                  <option value="PENDING">PENDING</option>
                  <option value="CANCEL">CANCEL</option>
                </select>
              </div>

              {/* Status Dokumen Select */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Status Dokumen
                </label>
                {editingContract.dokSales === "Belum Upload" ? (
                  <p className="text-xs text-slate-500 italic px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                    Belum Upload — status dokumen dapat diubah setelah sales mengunggah dokumentasi project.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <select
                      value={editDokSales}
                      onChange={(e) => setEditDokSales(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                    >
                      <option value="Proses Verifikasi">Proses Verifikasi</option>
                      <option value="Disetujui">Disetujui</option>
                      <option value="Ditolak">Ditolak</option>
                    </select>

                    {editDokSales === "Ditolak" && (
                      <div className="space-y-1">
                        <label className="block text-xs font-bold uppercase tracking-wider text-rose-700">
                          Alasan Penolakan <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                          rows={3}
                          value={editAlasanPenolakan}
                          onChange={(e) => setEditAlasanPenolakan(e.target.value)}
                          placeholder="Tuliskan alasan penolakan dokumentasi (wajib diisi)..."
                          className="w-full px-3 py-2 bg-rose-50/40 border border-rose-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all resize-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Ringkasan & Akses Pencatatan Biaya Lainnya + Pajak */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(["biayaLainnya", "pajak"] as const).map((finKind) => {
                  const cfg = FINANCIAL_KIND_META[finKind];
                  const totalVal = getTotalFinancial(editingContract, finKind);
                  const countItems = getEffectiveFinancialItems(editingContract, finKind).length;
                  return (
                    <div
                      key={finKind}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          {cfg.label} ({countItems} catat)
                        </span>
                        <span className="text-xs font-extrabold text-slate-800 font-mono">
                          {fmtCurrencyWithZero(totalVal)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openFinancialModal(editingContract, finKind)}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold transition-colors whitespace-nowrap"
                      >
                        Catat / Kelola
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Status Bukti Potong Pajak */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Status Bukti Potong Pajak
                </label>
                <select
                  value={editStatusBuktiPotong}
                  onChange={(e) => setEditStatusBuktiPotong(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                >
                  <option value="Belum Diterima">Belum Diterima</option>
                  <option value="Sudah Diterima">Sudah Diterima</option>
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Status penerimaan bukti potong pajak dari bendahara / instansi.
                </p>
              </div>

              {modalError && (
                <div className="rounded-xl bg-rose-50 p-2.5 text-rose-600 text-xs font-semibold border border-rose-200">
                  {modalError}
                </div>
              )}

              {modalSuccess && (
                <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-600 text-xs font-semibold border border-emerald-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{modalSuccess}</span>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-100 bg-slate-50/50">
              <button
                type="button"
                onClick={() => setEditingContract(null)}
                disabled={savingEdit}
                className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveModal}
                disabled={savingEdit}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-xs hover:shadow-md transition-all disabled:opacity-50 active:scale-95"
              >
                {savingEdit ? "Menyimpan..." : "Simpan Status"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal Detail Project ─── */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-sm shadow-blue-500/20 flex-shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Detail Data Project
                  </h3>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    {selectedDetail.nomorKontrak}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedDetail(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="overflow-y-auto p-6 space-y-5 text-sm">
              {/* Ringkasan Utama Card */}
              <div className="rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50/40 p-5 border border-blue-100 shadow-2xs space-y-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600 block">
                    Instansi & Pengadaan
                  </span>
                  <div className="text-base font-extrabold text-slate-900 mt-0.5">
                    {selectedDetail.instansi || "—"}
                  </div>
                  <div className="text-xs font-medium text-slate-600 mt-1">
                    {selectedDetail.namaPengadaan || "—"}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-blue-200/50">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                      Nilai Pengadaan / Kontrak
                    </span>
                    <span className="text-lg font-black text-blue-900">
                      {fmtCurrency(selectedDetail.nominalKontrak)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Status Project */}
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                      selectedDetail.status === "DONE PROJECT"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : selectedDetail.status === "CANCEL"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-slate-100 text-slate-700 border-slate-200"
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${
                        selectedDetail.status === "DONE PROJECT" ? "bg-emerald-500" : selectedDetail.status === "CANCEL" ? "bg-rose-500" : "bg-slate-400"
                      }`} />
                      {selectedDetail.status || "PENAGIHAN"}
                    </span>

                    {/* Dok Sales */}
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border inline-flex items-center gap-1 ${
                        selectedDetail.dokSales === "Disetujui" || selectedDetail.dokSales === "Sudah Upload"
                          ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                          : selectedDetail.dokSales === "Ditolak"
                            ? "text-rose-700 bg-rose-50 border-rose-200"
                            : selectedDetail.dokSales === "Proses Verifikasi"
                              ? "text-amber-700 bg-amber-50 border-amber-200"
                              : "text-slate-600 bg-slate-100 border-slate-200"
                      }`}
                    >
                      {selectedDetail.dokSales === "Disetujui" || selectedDetail.dokSales === "Sudah Upload" ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Dok: {selectedDetail.dokSales === "Disetujui" ? "Disetujui" : "Sudah Upload"}
                        </>
                      ) : selectedDetail.dokSales === "Ditolak" ? (
                        <>
                          <XCircle className="w-3.5 h-3.5 text-rose-600" />
                          Dok: Ditolak
                        </>
                      ) : selectedDetail.dokSales === "Proses Verifikasi" ? (
                        <>
                          <Clock className="w-3.5 h-3.5 text-amber-500" />
                          Dok: Proses Verifikasi
                        </>
                      ) : (
                        <>
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          Dok: Belum Upload
                        </>
                      )}
                    </span>

                    {/* Usulan Status Otomatis jika status saat ini belum sesuai rekomendasi */}
                    {(() => {
                      const suggestion = getSuggestedProjectStatus(selectedDetail);
                      if (suggestion.isMatch) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => handleApplySuggestedStatus(selectedDetail, suggestion.status)}
                          className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-all inline-flex items-center gap-1.5 animate-pulse"
                          title={suggestion.reason}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Terapkan Usulan: {suggestion.status}</span>
                        </button>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {selectedDetail.dokSales === "Ditolak" && (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-800 space-y-1.5 shadow-2xs">
                  <div className="flex items-center gap-1.5 font-bold text-rose-900 text-sm">
                    <XCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                    <span>Dokumentasi Ditolak oleh Admin</span>
                  </div>
                  <div className="text-rose-700 pl-5.5">
                    <strong>Alasan Penolakan:</strong>{" "}
                    {selectedDetail.alasanPenolakan || selectedDetail.dokVerifikasi?.alasanPenolakan || "Tidak ada keterangan."}
                  </div>
                  {selectedDetail.dokVerifikasi?.verifiedBy && (
                    <div className="text-[11px] text-rose-500 pl-5.5">
                      Ditolak oleh {selectedDetail.dokVerifikasi.verifiedBy}
                      {selectedDetail.dokVerifikasi.verifiedAt ? ` (${fmtDate(selectedDetail.dokVerifikasi.verifiedAt)})` : ""}
                    </div>
                  )}
                </div>
              )}

              {(selectedDetail.dokSales === "Disetujui" || selectedDetail.dokSales === "Sudah Upload") && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-800 flex items-center justify-between shadow-2xs">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                    <div>
                      <span className="font-bold text-emerald-900 block">Dokumentasi Disetujui Admin</span>
                      <span className="text-[11px] text-emerald-700">
                        {selectedDetail.dokVerifikasi?.verifiedBy
                          ? `Disetujui oleh ${selectedDetail.dokVerifikasi.verifiedBy}${selectedDetail.dokVerifikasi.verifiedAt ? ` pada ${fmtDate(selectedDetail.dokVerifikasi.verifiedAt)}` : ""}`
                          : "Dokumentasi telah diverifikasi dan disetujui."}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {selectedDetail.dokSales === "Proses Verifikasi" && selectedDetail.dokVerifikasi?.issues?.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-800 space-y-1.5">
                  <span className="font-bold uppercase tracking-wider text-[10px] block">
                    Hasil verifikasi otomatis — perlu diperiksa
                  </span>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {selectedDetail.dokVerifikasi.issues.map((msg: string, i: number) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Grid Informasi Detail */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Bendera */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Bendera Perusahaan
                  </span>
                  <span className="font-semibold text-slate-800">
                    {selectedDetail.bendera || selectedDetail.perusahaan || "—"}
                  </span>
                </div>

                {/* No Kontrak */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Nomor Kontrak / SPK
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-800">
                    {selectedDetail.nomorKontrak || "—"}
                  </span>
                </div>

                {/* Marketing */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Marketing / Sales
                  </span>
                  <span className="font-semibold text-slate-800">
                    {selectedDetail.marketing || "—"}
                  </span>
                </div>

                {/* PIC */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    PIC Admin
                  </span>
                  <span className="font-semibold text-slate-800">
                    {selectedDetail.pic || "—"}
                  </span>
                </div>

                {/* Tanggal Kontrak */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Tanggal Kontrak
                  </span>
                  <span className="font-medium text-slate-800">
                    {fmtDate(selectedDetail.tanggalKontrak)}
                  </span>
                </div>

                {/* Tanggal Berakhir */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Tanggal Berakhir Kontrak
                  </span>
                  <span className="font-medium text-slate-800">
                    {fmtDate(selectedDetail.tanggalBerakhirKontrak)}
                  </span>
                </div>

                {/* Tanggal Penyerahan */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Tanggal Penyerahan
                  </span>
                  <span className="font-medium text-slate-800">
                    {fmtDate(selectedDetail.tanggalPenyerahan)}
                  </span>
                </div>

                {/* Biaya Lainnya */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Biaya Lainnya
                  </span>
                  <span className="font-semibold text-slate-800 font-mono">
                    {fmtCurrencyWithZero(getTotalFinancial(selectedDetail, "biayaLainnya"))}
                  </span>
                </div>

                {/* Pajak */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Pajak
                  </span>
                  <span className="font-semibold text-slate-800 font-mono">
                    {fmtCurrencyWithZero(getTotalFinancial(selectedDetail, "pajak"))}
                  </span>
                </div>

                {/* Status Bukti Potong Pajak */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                      Bukti Potong Pajak
                    </span>
                    <span className="font-semibold text-xs text-slate-800">
                      {getTotalFinancial(selectedDetail, "pajak") > 0 ? selectedDetail.statusBuktiPotong || "Belum Diterima" : "Tanpa Pajak"}
                    </span>
                  </div>
                  {getTotalFinancial(selectedDetail, "pajak") > 0 && (
                    <button
                      type="button"
                      onClick={() => handleToggleBuktiPotong(selectedDetail)}
                      disabled={savingInlineField === `${selectedDetail.nomorKontrak}_statusBuktiPotong`}
                      className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all inline-flex items-center gap-1 shadow-2xs hover:scale-105 active:scale-95 cursor-pointer ${
                        (selectedDetail.statusBuktiPotong || "Belum Diterima") === "Sudah Diterima"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                          : "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
                      }`}
                      title="Klik untuk ubah status bukti potong pajak"
                    >
                      {savingInlineField === `${selectedDetail.nomorKontrak}_statusBuktiPotong` ? (
                        <Loader2 className="w-3 h-3 animate-spin text-slate-500" />
                      ) : (selectedDetail.statusBuktiPotong || "Belum Diterima") === "Sudah Diterima" ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-amber-500" />
                      )}
                      <span>{(selectedDetail.statusBuktiPotong || "Belum Diterima") === "Sudah Diterima" ? "Sudah Diterima" : "Belum Diterima"}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* ─── Pencatatan Pembayaran & Sisa Tagihan ─── */}
              {(() => {
                const totalTerbayar = getTotalTerbayar(selectedDetail);
                const sisa = getSisaTagihan(selectedDetail);
                const nominal = selectedDetail.nominalKontrak || 0;
                const pct = nominal > 0 ? Math.min(100, Math.max(0, Math.round((totalTerbayar / nominal) * 100))) : 0;
                const isLunas = sisa <= 0 && nominal > 0;

                return (
                  <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                          <Receipt className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                            Pencatatan Pembayaran & Sisa Tagihan
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            Status pembayaran masuk dan sisa tagihan kontrak
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openPaymentModal(selectedDetail)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-2xs active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Catat Pembayaran</span>
                      </button>
                    </div>

                    {/* Ringkasan Finansial Kartu */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5">
                          Nominal Kontrak
                        </span>
                        <span className="text-sm font-extrabold text-slate-900">
                          {fmtCurrencyWithZero(nominal)}
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5">
                          Biaya Lainnya
                        </span>
                        <span className="text-sm font-extrabold text-slate-800">
                          {fmtCurrencyWithZero(getTotalFinancial(selectedDetail, "biayaLainnya"))}
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5">
                          Pajak
                        </span>
                        <span className="text-sm font-extrabold text-slate-800">
                          {fmtCurrencyWithZero(getTotalFinancial(selectedDetail, "pajak"))}
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block mb-0.5">
                            Total Terbayar
                          </span>
                          <span className="text-[10px] font-bold text-emerald-600">
                            {pct}%
                          </span>
                        </div>
                        <span className="text-sm font-extrabold text-emerald-700">
                          {fmtCurrencyWithZero(totalTerbayar)}
                        </span>
                      </div>

                      <div className={`p-3 rounded-xl border col-span-2 sm:col-span-1 ${isLunas ? "bg-emerald-50/50 border-emerald-200" : sisa > 0 ? "bg-rose-50/70 border-rose-100" : "bg-slate-50 border-slate-100"}`}>
                        <div className="flex items-center justify-between">
                          <span className={`text-[10px] font-bold uppercase tracking-wider block mb-0.5 ${isLunas ? "text-emerald-700" : sisa > 0 ? "text-rose-700" : "text-slate-500"}`}>
                            Sisa Tagihan
                          </span>
                          {isLunas && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800">
                              Lunas
                            </span>
                          )}
                        </div>
                        <span className={`text-sm font-extrabold ${isLunas ? "text-emerald-700" : sisa > 0 ? "text-rose-600" : "text-slate-900"}`}>
                          {fmtCurrencyWithZero(sisa)}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-semibold text-slate-500">
                        <span>Realisasi Pembayaran</span>
                        <span>{pct}% Terbayar</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200/50">
                        <div
                          className={`h-full transition-all duration-300 ${isLunas ? "bg-emerald-500" : "bg-blue-600"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {/* Riwayat Pembayaran Masuk */}
                    <div className="pt-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-2">
                        Riwayat Pembayaran Masuk ({selectedDetail.pembayaran?.length || 0})
                      </span>

                      {!selectedDetail.pembayaran || selectedDetail.pembayaran.length === 0 ? (
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center">
                          <p className="text-xs font-medium text-slate-600">Belum ada pembayaran yang dicatat</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Klik tombol &quot;Catat Pembayaran&quot; untuk menambahkan termin pembayaran masuk.
                          </p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              <tr>
                                <th className="py-2 px-3">Tanggal</th>
                                <th className="py-2 px-3 text-right">Jumlah (Rp)</th>
                                <th className="py-2 px-3">Keterangan / Termin</th>
                                <th className="py-2 px-3">Dicatat Oleh</th>
                                <th className="py-2 px-2 text-center w-10">Aksi</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {selectedDetail.pembayaran.map((p, idx) => (
                                <tr key={p.id || idx} className="hover:bg-slate-50/60 transition-colors">
                                  <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                                    {fmtDate(p.tanggal)}
                                  </td>
                                  <td className="py-2.5 px-3 font-bold text-emerald-700 text-right whitespace-nowrap">
                                    {fmtCurrencyWithZero(p.jumlah)}
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-600">
                                    {p.keterangan || "—"}
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-500 text-[11px] whitespace-nowrap">
                                    {p.createdBy || "Admin"}
                                  </td>
                                  <td className="py-2.5 px-2 text-center">
                                    <div className="flex items-center justify-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => { openPaymentModal(selectedDetail); startEditPayment(p); }}
                                        className="p-1 rounded-md text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors"
                                        title="Edit pembayaran"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeletePayment(selectedDetail, p.id)}
                                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                        title="Hapus pembayaran"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* ─── Pencatatan Biaya Lainnya & Pajak ─── */}
              {(["biayaLainnya", "pajak"] as const).map((finKind) => {
                const cfg = FINANCIAL_KIND_META[finKind];
                const items = getEffectiveFinancialItems(selectedDetail, finKind);
                const totalVal = getTotalFinancial(selectedDetail, finKind);
                const isBiaya = finKind === "biayaLainnya";
                const iconCls = isBiaya
                  ? "bg-indigo-50 text-indigo-600"
                  : "bg-violet-50 text-violet-600";
                const btnCls = isBiaya
                  ? "bg-indigo-600 hover:bg-indigo-700"
                  : "bg-violet-600 hover:bg-violet-700";
                const amountTextCls = isBiaya ? "text-indigo-700" : "text-violet-700";

                return (
                  <div
                    key={finKind}
                    className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div className="flex items-center gap-2">
                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${iconCls}`}>
                          <Wallet className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                            {cfg.title}
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            Total {cfg.label}: <strong className={amountTextCls}>{fmtCurrencyWithZero(totalVal)}</strong> ({items.length} catatan)
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openFinancialModal(selectedDetail, finKind)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-white rounded-xl text-xs font-bold transition-all shadow-2xs active:scale-95 ${btnCls}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Catat {cfg.label}</span>
                      </button>
                    </div>

                    {items.length === 0 ? (
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center">
                        <p className="text-xs font-medium text-slate-600">
                          Belum ada {cfg.label.toLowerCase()} yang dicatat
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Klik tombol &quot;Catat {cfg.label}&quot; untuk menambahkan catatan.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            <tr>
                              <th className="py-2 px-3">Tanggal</th>
                              <th className="py-2 px-3 text-right">Jumlah (Rp)</th>
                              <th className="py-2 px-3">Keterangan</th>
                              <th className="py-2 px-3">Dicatat Oleh</th>
                              <th className="py-2 px-2 text-center w-10">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {items.map((item, idx) => (
                              <tr key={item.id || idx} className="hover:bg-slate-50/60 transition-colors">
                                <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                                  {fmtDate(item.tanggal)}
                                </td>
                                <td className={`py-2.5 px-3 font-bold text-right whitespace-nowrap ${amountTextCls}`}>
                                  {fmtCurrencyWithZero(item.jumlah)}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">
                                  {item.keterangan || "—"}
                                </td>
                                <td className="py-2.5 px-3 text-slate-500 text-[11px] whitespace-nowrap">
                                  {item.createdBy || "Admin"}
                                </td>
                                <td className="py-2.5 px-2 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        openFinancialModal(selectedDetail, finKind);
                                        startEditFinancialItem(item);
                                      }}
                                      className="p-1 rounded-md text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors"
                                      title={`Edit ${cfg.label.toLowerCase()}`}
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteFinancialItem(selectedDetail, finKind, item.id)}
                                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                      title={`Hapus ${cfg.label.toLowerCase()}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Dokumentasi Project (Foto & Video) */}
              <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                      <ImageIcon className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Dokumentasi Project
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Foto serah terima, foto produk, dan video dokumentasi yang diunggah
                      </p>
                    </div>
                  </div>
                  {dokDetail && (
                    <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 px-2.5 py-1 rounded-lg">
                      Oleh: <strong className="text-slate-800">{dokDetail.namaSales || "Sales"}</strong>
                      {dokDetail.tanggalReport ? ` (${fmtDate(dokDetail.tanggalReport)})` : ""}
                    </div>
                  )}
                </div>

                {dokRiwayat.length > 0 && (
                  <details className="rounded-xl border border-amber-200 bg-amber-50/50 px-3 py-2">
                    <summary className="cursor-pointer text-[11px] font-bold text-amber-800">
                      Versi sebelumnya ({dokRiwayat.length}) — diarsipkan, tidak dihapus
                    </summary>
                    <ul className="mt-2 space-y-2">
                      {dokRiwayat.map((v, i) => (
                        <li
                          key={`${v.createdAt}-${i}`}
                          className="rounded-lg bg-white border border-amber-100 p-2.5 text-[11px] text-slate-600"
                        >
                          <div className="font-semibold text-slate-800">
                            Versi {v.version ?? 1}
                            <span className="font-normal text-slate-500">
                              {" "}· oleh {v.namaSales || "Sales"}
                              {v.tanggalReport ? ` (${fmtDate(v.tanggalReport)})` : ""}
                            </span>
                          </div>
                          <div className="text-slate-500">
                            Diarsipkan {fmtDate(v.archivedAt)}
                            {v.archivedBy ? ` oleh ${v.archivedBy}` : ""}
                          </div>
                          <ul className="mt-1.5 space-y-1">
                            {(v.barang || []).map((b, bi) => (
                              <li key={bi} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                <span className="font-medium text-slate-700">
                                  {b.unitProduk || `Barang ${bi + 1}`}
                                </span>
                                {[
                                  { label: "Foto Serah Terima", url: b.fotoSerahTerima },
                                  { label: "Foto Barang", url: b.fotoBarang },
                                  { label: "Video", url: b.videoBarang },
                                ]
                                  .filter((m) => m.url)
                                  .map((m) => (
                                    <a
                                      key={m.label}
                                      href={m.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      {m.label}
                                    </a>
                                  ))}
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {/* Panel Aksi Verifikasi Admin */}
                {selectedDetail.dokSales !== "Belum Upload" && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                          Tindakan Verifikasi Admin
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {selectedDetail.dokSales === "Disetujui" || selectedDetail.dokSales === "Sudah Upload" ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Disetujui
                            </span>
                          ) : selectedDetail.dokSales === "Ditolak" ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 bg-rose-100/70 px-2 py-0.5 rounded-full">
                              <XCircle className="w-3.5 h-3.5" /> Ditolak
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-100/70 px-2 py-0.5 rounded-full">
                              <Clock className="w-3.5 h-3.5" /> Menunggu Verifikasi
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleQuickApprove(selectedDetail.nomorKontrak)}
                          disabled={verifyingDok || selectedDetail.dokSales === "Disetujui"}
                          className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-all disabled:opacity-50 active:scale-95 inline-flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{selectedDetail.dokSales === "Disetujui" ? "Sudah Disetujui" : "Setujui Dokumentasi"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowTolakPrompt((prev) => !prev);
                            setTolakReason(selectedDetail.alasanPenolakan || selectedDetail.dokVerifikasi?.alasanPenolakan || "");
                          }}
                          disabled={verifyingDok}
                          className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-all disabled:opacity-50 active:scale-95 inline-flex items-center gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Tolak...</span>
                        </button>
                      </div>
                    </div>

                    {showTolakPrompt && (
                      <div className="pt-2.5 border-t border-slate-200 space-y-2">
                        <label className="block text-xs font-bold text-rose-700">
                          Alasan Penolakan Dokumentasi <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                          rows={2}
                          value={tolakReason}
                          onChange={(e) => setTolakReason(e.target.value)}
                          placeholder="Jelaskan alasan penolakan dokumentasi (wajib diisi, mis. foto barang tidak sesuai)..."
                          className="w-full px-3 py-2 text-xs bg-white border border-rose-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 resize-none text-slate-800 placeholder-slate-400"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowTolakPrompt(false)}
                            className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/50 rounded-lg"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickReject(selectedDetail.nomorKontrak)}
                            disabled={verifyingDok || !tolakReason.trim()}
                            className="px-3.5 py-1.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-lg disabled:opacity-50 transition-all shadow-xs"
                          >
                            {verifyingDok ? "Menyimpan..." : "Konfirmasi Tolak"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {loadingDok ? (
                  <div className="py-8 flex flex-col items-center justify-center text-slate-400 gap-2">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                    <span className="text-xs font-medium">Memuat dokumentasi project...</span>
                  </div>
                ) : !dokDetail || !dokDetail.barang || dokDetail.barang.length === 0 ? (
                  <div className="py-6 px-4 rounded-xl bg-slate-50 border border-slate-100 text-center">
                    <AlertCircle className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
                    <p className="text-xs font-semibold text-slate-700">Belum Ada Dokumentasi Project</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Foto dan video dokumentasi belum diunggah oleh sales untuk kontrak ini.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {dokDetail.barang.map((b: any, idx: number) => {
                      const hasSerahTerima = !!b.fotoSerahTerima;
                      const hasFotoBarang = !!b.fotoBarang;
                      const hasVideo = !!b.videoBarang;
                      const hasAnyMedia = hasSerahTerima || hasFotoBarang || hasVideo;

                      return (
                        <div
                          key={idx}
                          className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3"
                        >
                          {/* Info Barang */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                            <div>
                              <span className="text-xs font-bold text-slate-800">
                                Barang #{idx + 1}: {b.unitProduk || "Produk"}
                              </span>
                              <span className="text-xs text-slate-500 ml-1.5">
                                ({b.merekBarang || "-"} {b.tipeBarang ? `• ${b.tipeBarang}` : ""})
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="px-2 py-0.5 text-[11px] font-bold bg-white text-slate-700 rounded-md border border-slate-200">
                                {b.jumlahUnit || 0} Unit
                              </span>
                              <span
                                className={`px-2 py-0.5 text-[10px] font-bold rounded-md uppercase tracking-wider border ${
                                  b.kondisiBarang === "BARU"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-rose-50 text-rose-700 border-rose-200"
                                }`}
                              >
                                {b.kondisiBarang || "—"}
                              </span>
                            </div>
                          </div>

                          {b.kendala && (
                            <div className="text-[11px] bg-rose-50 text-rose-700 border border-rose-200 px-3 py-1.5 rounded-lg">
                              <strong>Kendala:</strong> {b.kendala}
                            </div>
                          )}

                          {/* Grid Media Upload */}
                          {hasAnyMedia ? (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              {/* Foto Serah Terima */}
                              <div className="rounded-xl border border-slate-200 bg-white p-2.5 flex flex-col justify-between">
                                <div>
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1.5">
                                    Foto Serah Terima
                                  </span>
                                  {hasSerahTerima ? (
                                    <div
                                      onClick={() =>
                                        setPreviewMedia({
                                          url: b.fotoSerahTerima,
                                          title: `Foto Serah Terima - ${b.unitProduk || "Barang"}`,
                                        })
                                      }
                                      className="relative group overflow-hidden rounded-lg aspect-video bg-slate-100 flex items-center justify-center border border-slate-100 cursor-pointer"
                                    >
                                      <img
                                        src={b.fotoSerahTerima}
                                        alt="Foto Serah Terima"
                                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                                      />
                                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[11px] font-semibold gap-1">
                                        <Eye className="w-3.5 h-3.5" />
                                        <span>Lihat</span>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="aspect-video rounded-lg bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-[10px] text-slate-400">
                                      Tidak ada foto
                                    </div>
                                  )}
                                </div>
                                {hasSerahTerima && (
                                  <div className="pt-2 flex items-center justify-between gap-1 border-t border-slate-100 mt-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewMedia({
                                          url: b.fotoSerahTerima,
                                          title: `Foto Serah Terima - ${b.unitProduk || "Barang"}`,
                                        })
                                      }
                                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>Preview</span>
                                    </button>
                                    <a
                                      href={b.fotoSerahTerima}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      <span>Buka Link</span>
                                    </a>
                                  </div>
                                )}
                              </div>

                              {/* Foto Barang */}
                              <div className="rounded-xl border border-slate-200 bg-white p-2.5 flex flex-col justify-between">
                                <div>
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1.5">
                                    Foto Barang
                                  </span>
                                  {hasFotoBarang ? (
                                    <div
                                      onClick={() =>
                                        setPreviewMedia({
                                          url: b.fotoBarang,
                                          title: `Foto Barang - ${b.unitProduk || "Barang"}`,
                                        })
                                      }
                                      className="relative group overflow-hidden rounded-lg aspect-video bg-slate-100 flex items-center justify-center border border-slate-100 cursor-pointer"
                                    >
                                      <img
                                        src={b.fotoBarang}
                                        alt="Foto Barang"
                                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                                      />
                                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[11px] font-semibold gap-1">
                                        <Eye className="w-3.5 h-3.5" />
                                        <span>Lihat</span>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="aspect-video rounded-lg bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-[10px] text-slate-400">
                                      Tidak ada foto
                                    </div>
                                  )}
                                </div>
                                {hasFotoBarang && (
                                  <div className="pt-2 flex items-center justify-between gap-1 border-t border-slate-100 mt-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewMedia({
                                          url: b.fotoBarang,
                                          title: `Foto Barang - ${b.unitProduk || "Barang"}`,
                                        })
                                      }
                                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>Preview</span>
                                    </button>
                                    <a
                                      href={b.fotoBarang}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      <span>Buka Link</span>
                                    </a>
                                  </div>
                                )}
                              </div>

                              {/* Video Barang */}
                              <div className="rounded-xl border border-slate-200 bg-white p-2.5 flex flex-col justify-between">
                                <div>
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1.5">
                                    Video Barang
                                  </span>
                                  {hasVideo ? (
                                    <div className="relative overflow-hidden rounded-lg aspect-video bg-black flex items-center justify-center">
                                      <video
                                        src={b.videoBarang}
                                        controls
                                        className="w-full h-full object-cover"
                                      />
                                    </div>
                                  ) : (
                                    <div className="aspect-video rounded-lg bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-[10px] text-slate-400">
                                      Tidak ada video
                                    </div>
                                  )}
                                </div>
                                {hasVideo && (
                                  <div className="pt-2 flex items-center justify-between gap-1 border-t border-slate-100 mt-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewMedia({
                                          url: b.videoBarang,
                                          title: `Video Barang - ${b.unitProduk || "Barang"}`,
                                          isVideo: true,
                                        })
                                      }
                                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1"
                                    >
                                      <Video className="w-3 h-3" />
                                      <span>Putar Penuh</span>
                                    </button>
                                    <a
                                      href={b.videoBarang}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      <span>Buka Link</span>
                                    </a>
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-400 italic">
                              Tidak ada berkas foto maupun video yang dilampirkan untuk barang ini.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Request IDs */}
              {selectedDetail.requestIds && selectedDetail.requestIds.length > 0 && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-800 block">
                    Request ID Terkait (E-Procurement)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedDetail.requestIds.map((id: string) => (
                      <span key={id} className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 text-xs font-semibold px-2.5 py-1 rounded-lg border border-indigo-200">
                        <Tag className="w-3 h-3" />
                        <span>{id}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Keterangan & Catatan */}
              {(selectedDetail.keterangan || selectedDetail.catatan) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {selectedDetail.keterangan && (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Keterangan
                      </span>
                      <p className="text-slate-700 whitespace-pre-wrap">{selectedDetail.keterangan}</p>
                    </div>
                  )}
                  {selectedDetail.catatan && (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Catatan
                      </span>
                      <p className="text-slate-700 whitespace-pre-wrap">{selectedDetail.catatan}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex-shrink-0">
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs transition-colors"
              >
                Tutup
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = selectedDetail;
                  setSelectedDetail(null);
                  openEditModal(target);
                }}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-xs hover:shadow-md transition-all active:scale-95 flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Ubah Status</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal Pencatatan Pembayaran & Sisa Tagihan ─── */}
      {paymentContract && (() => {
        const totalTerbayar = getTotalTerbayar(paymentContract);
        const sisa = getSisaTagihan(paymentContract);
        const nominal = paymentContract.nominalKontrak || 0;
        const pct = nominal > 0 ? Math.min(100, Math.max(0, Math.round((totalTerbayar / nominal) * 100))) : 0;
        const isLunas = sisa <= 0 && nominal > 0;

        return (
          <div className="fixed inset-0 z-[55] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-emerald-50/50 flex-shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm shadow-emerald-600/20 flex-shrink-0">
                    <Receipt className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">
                      Pencatatan Pembayaran
                    </h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5 truncate max-w-sm">
                      {paymentContract.nomorKontrak} {paymentContract.instansi ? `• ${paymentContract.instansi}` : ""}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setPaymentContract(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                  title="Tutup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="overflow-y-auto p-6 space-y-5 text-xs sm:text-sm">
                {/* Ringkasan Finansial 3 Kartu */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5">
                      Nominal Kontrak
                    </span>
                    <span className="text-base font-extrabold text-slate-900">
                      {fmtCurrencyWithZero(nominal)}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block mb-0.5">
                        Total Terbayar
                      </span>
                      <span className="text-[10px] font-bold text-emerald-600">
                        {pct}%
                      </span>
                    </div>
                    <span className="text-base font-extrabold text-emerald-700">
                      {fmtCurrencyWithZero(totalTerbayar)}
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${isLunas ? "bg-emerald-50 border-emerald-200" : sisa > 0 ? "bg-rose-50/70 border-rose-100" : "bg-slate-50 border-slate-100"}`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-bold uppercase tracking-wider block mb-0.5 ${isLunas ? "text-emerald-700" : sisa > 0 ? "text-rose-700" : "text-slate-500"}`}>
                        Sisa Tagihan
                      </span>
                      {isLunas && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800">
                          Lunas
                        </span>
                      )}
                    </div>
                    <span className={`text-base font-extrabold ${isLunas ? "text-emerald-700" : sisa > 0 ? "text-rose-600" : "text-slate-900"}`}>
                      {fmtCurrencyWithZero(sisa)}
                    </span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-slate-500">
                    <span>Realisasi Pembayaran</span>
                    <span className="font-bold text-slate-700">{pct}% ({fmtCurrencyWithZero(totalTerbayar)} / {fmtCurrencyWithZero(nominal)})</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden border border-slate-200/50">
                    <div
                      className={`h-full transition-all duration-300 ${isLunas ? "bg-emerald-500" : "bg-emerald-600"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Form Input Pembayaran Masuk */}
                {!isLunas && (
                <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-4">
                  {/* Header Form */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                        <Plus className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-bold text-xs uppercase tracking-wider text-slate-800 block">
                          Tambah Pembayaran Masuk
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium">
                          Catat termin atau pelunasan pembayaran project
                        </span>
                      </div>
                    </div>
                    {sisa > 0 && (
                      <button
                        type="button"
                        onClick={() => setPaymentAmount(sisa)}
                        className="text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200/80 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1 active:scale-95"
                        title="Klik untuk mengisi nominal sesuai sisa tagihan"
                      >
                        <Sparkles className="w-3 h-3 text-emerald-600" />
                        <span>Bayar Sesuai Sisa: {fmtCurrencyWithZero(sisa)}</span>
                      </button>
                    )}
                  </div>

                  {/* Form Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                    {/* Tanggal Pembayaran */}
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Tanggal Pembayaran <span className="text-rose-500">*</span>
                      </label>
                      <div
                        onClick={(e) => {
                          const input = e.currentTarget.querySelector("input");
                          if (input && "showPicker" in HTMLInputElement.prototype) {
                            try { input.showPicker(); } catch (err) {}
                          }
                        }}
                        className="relative flex items-center bg-slate-50/70 hover:bg-slate-50 border border-slate-200 rounded-xl focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500 transition-all cursor-pointer overflow-hidden"
                      >
                        <div className="pl-3 pr-2 text-slate-400">
                          <Calendar className="w-4 h-4" />
                        </div>
                        <input
                          type="date"
                          value={paymentDate}
                          onChange={(e) => setPaymentDate(e.target.value)}
                          onClick={(e) => {
                            if ("showPicker" in HTMLInputElement.prototype) {
                              try { e.currentTarget.showPicker(); } catch (err) {}
                            }
                          }}
                          className="w-full h-10 pr-3 bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Jumlah Pembayaran */}
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Jumlah Pembayaran <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative flex items-center bg-slate-50/70 focus-within:bg-white border border-slate-200 rounded-xl focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500 transition-all overflow-hidden">
                        <span className="px-3 h-10 bg-slate-100/80 border-r border-slate-200 text-xs font-bold text-slate-600 flex items-center select-none">
                          Rp
                        </span>
                        <input
                          type="number"
                          min="1"
                          max={sisa > 0 ? sisa : undefined}
                          value={paymentAmount || ""}
                          onChange={(e) => setPaymentAmount(Number(e.target.value))}
                          placeholder={sisa > 0 ? `Maks. ${sisa}` : "0"}
                          className="w-full h-10 px-3 bg-transparent text-xs font-bold text-slate-800 focus:outline-none font-mono"
                        />
                      </div>
                    </div>

                    {/* Keterangan / Termin */}
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Keterangan / Termin <span className="text-slate-400 font-normal normal-case">(Opsional)</span>
                      </label>
                      <input
                        type="text"
                        value={paymentNote}
                        onChange={(e) => setPaymentNote(e.target.value)}
                        placeholder="Contoh: DP 30%, Termin 2 (40%), Pelunasan, Transfer BNI..."
                        className="w-full h-10 px-3.5 bg-slate-50/70 focus:bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                    </div>
                  </div>

                  {/* Ringkasan & Validasi Realtime */}
                  {paymentAmount > 0 && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600 font-medium">Nominal Pembayaran Masuk:</span>
                        <span className="font-bold text-emerald-700 font-mono text-sm">
                          {fmtCurrencyWithZero(paymentAmount)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1.5 border-t border-slate-200/60">
                        <span className="text-slate-600 font-medium">Estimasi Sisa Tagihan Setelah Ini:</span>
                        <span className={`font-bold font-mono ${sisa - paymentAmount <= 0 ? "text-emerald-700 font-extrabold" : sisa - paymentAmount < 0 ? "text-rose-600" : "text-blue-900"}`}>
                          {sisa - paymentAmount <= 0 ? "Rp 0 (Lunas)" : fmtCurrencyWithZero(sisa - paymentAmount)}
                        </span>
                      </div>
                      {paymentAmount > sisa && sisa > 0 && (
                        <div className="p-2 rounded-lg bg-rose-100/70 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-1.5">
                          <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
                          <span>Nominal pembayaran melebihi sisa tagihan saat ini ({fmtCurrencyWithZero(sisa)}).</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Status Pesan */}
                  {paymentError && (
                    <div className="rounded-xl bg-rose-50 p-3 text-rose-700 text-xs font-semibold border border-rose-200 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
                      <span>{paymentError}</span>
                    </div>
                  )}

                  {paymentSuccess && (
                    <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700 text-xs font-semibold border border-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600" />
                      <span>{paymentSuccess}</span>
                    </div>
                  )}

                  {/* Tombol Simpan */}
                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      disabled={savingPayment || (sisa > 0 && paymentAmount > sisa)}
                      onClick={() => handleAddPayment(paymentContract)}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 flex items-center gap-2"
                    >
                      {savingPayment && !editingPayment ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Menyimpan Pembayaran...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Simpan Pembayaran</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                )}

                {/* Inline Edit Form */}
                {editingPayment && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/80 border border-amber-200/90 shadow-xs space-y-4">
                    <div className="flex items-center gap-2.5 pb-1 border-b border-amber-200/60">
                      <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-xs">
                        <Pencil className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-bold text-xs uppercase tracking-wider text-amber-900 block">
                          Edit Pembayaran
                        </span>
                        <span className="text-[11px] text-amber-700/80 font-medium">
                          Perubahan nominal atau data pembayaran akan dicatat ke dalam audit log
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setEditingPayment(null); setPaymentError(""); }}
                        className="ml-auto text-xs text-amber-800 hover:text-amber-950 font-bold bg-white/80 border border-amber-200 px-2.5 py-1 rounded-lg transition-colors"
                      >
                        Batal
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Tanggal <span className="text-rose-500">*</span>
                        </label>
                        <div
                          onClick={(e) => {
                            const input = e.currentTarget.querySelector("input");
                            if (input && "showPicker" in HTMLInputElement.prototype) {
                              try { input.showPicker(); } catch (err) {}
                            }
                          }}
                          className="relative flex items-center bg-white border border-amber-200 rounded-xl focus-within:ring-2 focus-within:ring-amber-500/20 focus-within:border-amber-500 transition-all cursor-pointer overflow-hidden"
                        >
                          <div className="pl-3 pr-2 text-amber-600">
                            <Calendar className="w-4 h-4" />
                          </div>
                          <input
                            type="date"
                            value={editPaymentDate}
                            onChange={(e) => setEditPaymentDate(e.target.value)}
                            onClick={(e) => {
                              if ("showPicker" in HTMLInputElement.prototype) {
                                try { e.currentTarget.showPicker(); } catch (err) {}
                              }
                            }}
                            className="w-full h-10 pr-3 bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Jumlah Pembayaran <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative flex items-center bg-white border border-amber-200 rounded-xl focus-within:ring-2 focus-within:ring-amber-500/20 focus-within:border-amber-500 transition-all overflow-hidden">
                          <span className="px-3 h-10 bg-amber-100/70 border-r border-amber-200 text-xs font-bold text-amber-800 flex items-center select-none">
                            Rp
                          </span>
                          <input
                            type="number"
                            min="1"
                            value={editPaymentAmount || ""}
                            onChange={(e) => setEditPaymentAmount(Number(e.target.value))}
                            className="w-full h-10 px-3 bg-transparent text-xs font-bold text-slate-800 focus:outline-none font-mono"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Keterangan / Termin <span className="text-amber-600/70 font-normal normal-case">(Opsional)</span>
                        </label>
                        <input
                          type="text"
                          value={editPaymentNote}
                          onChange={(e) => setEditPaymentNote(e.target.value)}
                          placeholder="Keterangan pembayaran..."
                          className="w-full h-10 px-3.5 bg-white border border-amber-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Alasan Perubahan <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={editPaymentReason}
                          onChange={(e) => setEditPaymentReason(e.target.value)}
                          placeholder="Wajib diisi, contoh: Koreksi nominal, Salah input tanggal..."
                          className="w-full h-10 px-3.5 bg-white border border-amber-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                        />
                      </div>
                    </div>

                    {/* Perubahan preview */}
                    {(editPaymentAmount !== editingPayment.jumlah || editPaymentDate !== editingPayment.tanggal) && (
                      <div className="p-3 rounded-xl bg-amber-100/70 border border-amber-200 text-xs space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">
                          Perbandingan Perubahan:
                        </span>
                        {editPaymentAmount !== editingPayment.jumlah && (
                          <div className="flex justify-between items-center">
                            <span className="text-amber-800 font-medium">Nominal:</span>
                            <span className="font-mono">
                              <span className="text-rose-500 line-through mr-2 font-medium">{fmtCurrencyWithZero(editingPayment.jumlah)}</span>
                              <span className="text-emerald-800 font-bold">{fmtCurrencyWithZero(editPaymentAmount)}</span>
                            </span>
                          </div>
                        )}
                        {editPaymentDate !== editingPayment.tanggal && (
                          <div className="flex justify-between items-center">
                            <span className="text-amber-800 font-medium">Tanggal:</span>
                            <span>
                              <span className="text-rose-500 line-through mr-2 font-medium">{fmtDate(editingPayment.tanggal)}</span>
                              <span className="text-emerald-800 font-bold">{fmtDate(editPaymentDate)}</span>
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {paymentError && (
                      <div className="rounded-xl bg-rose-50 p-3 text-rose-700 text-xs font-semibold border border-rose-200 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
                        <span>{paymentError}</span>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => { setEditingPayment(null); setPaymentError(""); }}
                        className="px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition-colors"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={savingPayment}
                        onClick={() => handleEditPayment(paymentContract)}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold transition-all shadow-xs hover:shadow-md disabled:opacity-50 active:scale-95 flex items-center gap-1.5"
                      >
                        {savingPayment ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Menyimpan...</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-3.5 h-3.5" />
                            <span>Simpan Perubahan</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Delete Confirmation */}
                {deletingPaymentId && (() => {
                  const dp = (paymentContract.pembayaran || []).find((p) => p.id === deletingPaymentId);
                  if (!dp) return null;
                  return (
                    <div className="p-4 rounded-2xl bg-rose-50/80 border border-rose-200 space-y-3">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-rose-500 text-white flex items-center justify-center">
                          <Trash2 className="w-3.5 h-3.5" />
                        </div>
                        <span className="font-bold text-xs uppercase tracking-wider text-rose-800">
                          Konfirmasi Hapus
                        </span>
                      </div>
                      <p className="text-xs text-rose-700">
                        Hapus pembayaran <strong>{fmtDate(dp.tanggal)}</strong> sebesar <strong>{fmtCurrencyWithZero(dp.jumlah)}</strong>?
                      </p>
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-rose-700 mb-1">
                          Alasan Penghapusan (opsional)
                        </label>
                        <input
                          type="text"
                          value={deletePaymentReason}
                          onChange={(e) => setDeletePaymentReason(e.target.value)}
                          placeholder="Contoh: Data duplikat, Salah input..."
                          className="w-full px-3 py-2 bg-white border border-rose-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => { setDeletingPaymentId(null); setDeletePaymentReason(""); }}
                          className="px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition-colors"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={savingPayment}
                          onClick={() => handleDeletePayment(paymentContract, deletingPaymentId, deletePaymentReason)}
                          className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs disabled:opacity-50 active:scale-95 flex items-center gap-1.5"
                        >
                          {savingPayment ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Menghapus...</span>
                            </>
                          ) : (
                            <>
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Ya, Hapus</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Tab Switcher: Riwayat / Audit Log */}
                <div className="flex items-center gap-1 border-b border-slate-200">
                  <button
                    type="button"
                    onClick={() => setPaymentTab("riwayat")}
                    className={`px-3 py-2 text-xs font-bold transition-colors border-b-2 ${paymentTab === "riwayat" ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5" />
                      Riwayat ({paymentContract.pembayaran?.length || 0})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentTab("audit")}
                    className={`px-3 py-2 text-xs font-bold transition-colors border-b-2 ${paymentTab === "audit" ? "border-amber-500 text-amber-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
                  >
                    <span className="flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5" />
                      Audit Log ({paymentContract.pembayaranAudit?.length || 0})
                    </span>
                  </button>
                </div>

                {/* Tab: Riwayat Pembayaran */}
                {paymentTab === "riwayat" && (
                <div className="space-y-2">
                  {!paymentContract.pembayaran || paymentContract.pembayaran.length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center">
                      <p className="text-xs font-medium text-slate-600">Belum ada riwayat pembayaran</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Gunakan formulir di atas untuk mencatat pembayaran pertama.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="py-2.5 px-3">Tanggal</th>
                            <th className="py-2.5 px-3 text-right">Jumlah Masuk</th>
                            <th className="py-2.5 px-3">Keterangan</th>
                            <th className="py-2.5 px-3">Dicatat Oleh</th>
                            <th className="py-2.5 px-2 text-center w-20">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {paymentContract.pembayaran.map((p, idx) => (
                            <tr key={p.id || idx} className={`hover:bg-slate-50/60 transition-colors ${editingPayment?.id === p.id ? "bg-amber-50/50" : ""}`}>
                              <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                                {fmtDate(p.tanggal)}
                              </td>
                              <td className="py-2.5 px-3 font-bold text-emerald-700 text-right whitespace-nowrap">
                                {fmtCurrencyWithZero(p.jumlah)}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">
                                {p.keterangan || "—"}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 text-[11px] whitespace-nowrap">
                                {p.createdBy || "Admin"}
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => startEditPayment(p)}
                                    className="p-1 rounded-md text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors"
                                    title="Edit pembayaran"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => { setDeletingPaymentId(p.id); setDeletePaymentReason(""); setPaymentError(""); }}
                                    className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                    title="Hapus pembayaran"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                )}

                {/* Tab: Audit Log */}
                {paymentTab === "audit" && (
                <div className="space-y-2">
                  {!paymentContract.pembayaranAudit || paymentContract.pembayaranAudit.length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center">
                      <p className="text-xs font-medium text-slate-600">Belum ada audit log</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Audit log akan muncul saat pembayaran diedit atau dihapus.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {paymentContract.pembayaranAudit.map((audit) => (
                        <div key={audit.id} className={`p-3 rounded-xl border ${audit.action === "DELETE" ? "bg-rose-50/50 border-rose-100" : "bg-amber-50/50 border-amber-100"}`}>
                          <div className="flex items-start justify-between mb-1.5">
                            <div className="flex items-center gap-2">
                              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${audit.action === "DELETE" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>
                                {audit.action === "DELETE" ? "DIHAPUS" : "DIEDIT"}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-700">
                                {audit.user}
                              </span>
                              {audit.role && (
                                <span className="text-[10px] text-slate-400 font-medium">
                                  ({audit.role})
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 font-medium whitespace-nowrap">
                              {new Date(audit.tanggal).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}{" "}
                              {new Date(audit.tanggal).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          </div>

                          <div className="space-y-1 text-[11px]">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-500 font-medium w-16">Sebelum:</span>
                              <span className="font-semibold text-slate-700">
                                {fmtDate(audit.oldData.tanggal)} — {fmtCurrencyWithZero(audit.oldData.jumlah)}
                                {audit.oldData.keterangan ? ` (${audit.oldData.keterangan})` : ""}
                              </span>
                            </div>
                            {audit.newData && (
                              <div className="flex items-center gap-2">
                                <span className="text-slate-500 font-medium w-16">Sesudah:</span>
                                <span className="font-semibold text-emerald-700">
                                  {fmtDate(audit.newData.tanggal)} — {fmtCurrencyWithZero(audit.newData.jumlah)}
                                  {audit.newData.keterangan ? ` (${audit.newData.keterangan})` : ""}
                                </span>
                              </div>
                            )}
                            {audit.reason && (
                              <div className="flex items-center gap-2">
                                <span className="text-slate-500 font-medium w-16">Alasan:</span>
                                <span className="font-medium text-slate-600 italic">{audit.reason}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setPaymentContract(null)}
                  className="px-5 py-2 border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── Modal Pencatatan Biaya Lainnya & Pajak ─── */}
      {financialModal && (() => {
        const target = financialModal.contract;
        const kind = financialModal.kind;
        const cfg = FINANCIAL_KIND_META[kind];
        const items = getEffectiveFinancialItems(target, kind);
        const totalRecorded = items.reduce((s, item) => s + (Number(item.jumlah) || 0), 0);
        const auditItems = (target[cfg.auditKey] as PembayaranAuditItem[] | undefined) || [];
        const nominal = target.nominalKontrak || 0;
        const pct = nominal > 0 ? Math.min(100, Math.max(0, Math.round((totalRecorded / nominal) * 100))) : 0;
        const isBiaya = kind === "biayaLainnya";
        const theme = isBiaya
          ? {
              headerBg: "bg-indigo-50/50",
              iconBox: "bg-indigo-600 shadow-indigo-600/20",
              summaryCard: "bg-indigo-50/70 border-indigo-100",
              summaryLabel: "text-indigo-700",
              summaryValue: "text-indigo-700",
              addIcon: "bg-indigo-600",
              focusRing: "focus-within:ring-indigo-500/20 focus-within:border-indigo-500",
              focusInput: "focus:ring-indigo-500/20 focus:border-indigo-500",
              submitBtn: "bg-indigo-600 hover:bg-indigo-700",
              tabActive: "border-indigo-600 text-indigo-700",
              amountText: "text-indigo-700",
            }
          : {
              headerBg: "bg-violet-50/50",
              iconBox: "bg-violet-600 shadow-violet-600/20",
              summaryCard: "bg-violet-50/70 border-violet-100",
              summaryLabel: "text-violet-700",
              summaryValue: "text-violet-700",
              addIcon: "bg-violet-600",
              focusRing: "focus-within:ring-violet-500/20 focus-within:border-violet-500",
              focusInput: "focus:ring-violet-500/20 focus:border-violet-500",
              submitBtn: "bg-violet-600 hover:bg-violet-700",
              tabActive: "border-violet-600 text-violet-700",
              amountText: "text-violet-700",
            };

        return (
          <div className="fixed inset-0 z-[55] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              {/* Header */}
              <div className={`flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0 ${theme.headerBg}`}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-2xl text-white flex items-center justify-center shadow-sm flex-shrink-0 ${theme.iconBox}`}>
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">
                      {cfg.title}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5 truncate max-w-sm">
                      {target.nomorKontrak} {target.instansi ? `• ${target.instansi}` : ""}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setFinancialModal(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                  title="Tutup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="overflow-y-auto p-6 space-y-5 text-xs sm:text-sm">
                {/* Ringkasan 3 Kartu */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5">
                      Nominal Kontrak
                    </span>
                    <span className="text-base font-extrabold text-slate-900">
                      {fmtCurrencyWithZero(nominal)}
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${theme.summaryCard}`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-bold uppercase tracking-wider block mb-0.5 ${theme.summaryLabel}`}>
                        Total {cfg.label}
                      </span>
                      {nominal > 0 && (
                        <span className={`text-[10px] font-bold ${theme.summaryLabel}`}>
                          {pct}%
                        </span>
                      )}
                    </div>
                    <span className={`text-base font-extrabold ${theme.summaryValue}`}>
                      {fmtCurrencyWithZero(totalRecorded)}
                    </span>
                  </div>

                  {kind === "pajak" ? (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Bukti Potong Pajak
                      </span>
                      {totalRecorded > 0 ? (
                        <button
                          type="button"
                          onClick={() => handleToggleBuktiPotong(target)}
                          disabled={savingInlineField === `${target.nomorKontrak}_statusBuktiPotong`}
                          className={`self-start px-2.5 py-0.5 rounded-full text-xs font-bold border transition-all inline-flex items-center gap-1 ${
                            (target.statusBuktiPotong || "Belum Diterima") === "Sudah Diterima"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              : "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
                          }`}
                        >
                          {savingInlineField === `${target.nomorKontrak}_statusBuktiPotong` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (target.statusBuktiPotong || "Belum Diterima") === "Sudah Diterima" ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Clock className="w-3 h-3 text-amber-500" />
                          )}
                          <span>{target.statusBuktiPotong || "Belum Diterima"}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 font-medium">Tanpa Pajak</span>
                      )}
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5">
                        Jumlah Catatan
                      </span>
                      <span className="text-base font-extrabold text-slate-800">
                        {items.length}x catat
                      </span>
                    </div>
                  )}
                </div>

                {/* Form Tambah Catatan */}
                <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-4">
                  <div className="flex items-center gap-2.5 pb-1 border-b border-slate-100">
                    <div className={`w-7 h-7 rounded-lg text-white flex items-center justify-center shadow-xs ${theme.addIcon}`}>
                      <Plus className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-bold text-xs uppercase tracking-wider text-slate-800 block">
                        {cfg.addTitle}
                      </span>
                      <span className="text-[11px] text-slate-500 font-medium">
                        {cfg.addSubtitle}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Tanggal <span className="text-rose-500">*</span>
                      </label>
                      <div
                        onClick={(e) => {
                          const input = e.currentTarget.querySelector("input");
                          if (input && "showPicker" in HTMLInputElement.prototype) {
                            try { input.showPicker(); } catch (err) {}
                          }
                        }}
                        className={`relative flex items-center bg-slate-50/70 hover:bg-slate-50 border border-slate-200 rounded-xl focus-within:ring-2 transition-all cursor-pointer overflow-hidden ${theme.focusRing}`}
                      >
                        <div className="pl-3 pr-2 text-slate-400">
                          <Calendar className="w-4 h-4" />
                        </div>
                        <input
                          type="date"
                          value={finDate}
                          onChange={(e) => setFinDate(e.target.value)}
                          onClick={(e) => {
                            if ("showPicker" in HTMLInputElement.prototype) {
                              try { e.currentTarget.showPicker(); } catch (err) {}
                            }
                          }}
                          className="w-full h-10 pr-3 bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Jumlah (Rp) <span className="text-rose-500">*</span>
                      </label>
                      <div className={`relative flex items-center bg-slate-50/70 focus-within:bg-white border border-slate-200 rounded-xl focus-within:ring-2 transition-all overflow-hidden ${theme.focusRing}`}>
                        <span className="px-3 h-10 bg-slate-100/80 border-r border-slate-200 text-xs font-bold text-slate-600 flex items-center select-none">
                          Rp
                        </span>
                        <input
                          type="number"
                          min="1"
                          value={finAmount || ""}
                          onChange={(e) => setFinAmount(Number(e.target.value))}
                          placeholder="0"
                          className="w-full h-10 px-3 bg-transparent text-xs font-bold text-slate-800 focus:outline-none font-mono"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Keterangan <span className="text-slate-400 font-normal normal-case">(Opsional)</span>
                      </label>
                      <input
                        type="text"
                        value={finNote}
                        onChange={(e) => setFinNote(e.target.value)}
                        placeholder={cfg.notePlaceholder}
                        className={`w-full h-10 px-3.5 bg-slate-50/70 focus:bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 transition-all ${theme.focusInput}`}
                      />
                    </div>
                  </div>

                  {finAmount > 0 && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">Nominal Ditambahkan:</span>
                        <span className={`font-bold font-mono text-sm ${theme.amountText}`}>
                          {fmtCurrencyWithZero(finAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/60">
                        <span className="text-slate-600 font-medium">Estimasi Total {cfg.label}:</span>
                        <span className="font-bold font-mono text-slate-900">
                          {fmtCurrencyWithZero(totalRecorded + finAmount)}
                        </span>
                      </div>
                    </div>
                  )}

                  {finError && !editingFinItem && (
                    <div className="rounded-xl bg-rose-50 p-3 text-rose-700 text-xs font-semibold border border-rose-200 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
                      <span>{finError}</span>
                    </div>
                  )}

                  {finSuccess && !editingFinItem && (
                    <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700 text-xs font-semibold border border-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600" />
                      <span>{finSuccess}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      disabled={savingFin}
                      onClick={() => handleAddFinancialItem(target, kind)}
                      className={`px-5 py-2.5 text-white rounded-xl text-xs font-bold transition-all shadow-xs hover:shadow-md disabled:opacity-50 active:scale-95 flex items-center gap-2 ${theme.submitBtn}`}
                    >
                      {savingFin && !editingFinItem ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Menyimpan...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Simpan {cfg.label}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Inline Edit Form */}
                {editingFinItem && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/80 border border-amber-200/90 shadow-xs space-y-4">
                    <div className="flex items-center gap-2.5 pb-1 border-b border-amber-200/60">
                      <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-xs">
                        <Pencil className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-bold text-xs uppercase tracking-wider text-amber-900 block">
                          Edit Catatan {cfg.label}
                        </span>
                        <span className="text-[11px] text-amber-700/80 font-medium">
                          Perubahan nominal atau data akan dicatat ke dalam audit log
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setEditingFinItem(null); setFinError(""); }}
                        className="ml-auto text-xs text-amber-800 hover:text-amber-950 font-bold bg-white/80 border border-amber-200 px-2.5 py-1 rounded-lg transition-colors"
                      >
                        Batal
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Tanggal <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative flex items-center bg-white border border-amber-200 rounded-xl focus-within:ring-2 focus-within:ring-amber-500/20 focus-within:border-amber-500 transition-all overflow-hidden">
                          <div className="pl-3 pr-2 text-amber-600">
                            <Calendar className="w-4 h-4" />
                          </div>
                          <input
                            type="date"
                            value={editFinDate}
                            onChange={(e) => setEditFinDate(e.target.value)}
                            className="w-full h-10 pr-3 bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Jumlah (Rp) <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative flex items-center bg-white border border-amber-200 rounded-xl focus-within:ring-2 focus-within:ring-amber-500/20 focus-within:border-amber-500 transition-all overflow-hidden">
                          <span className="px-3 h-10 bg-amber-100/70 border-r border-amber-200 text-xs font-bold text-amber-800 flex items-center select-none">
                            Rp
                          </span>
                          <input
                            type="number"
                            min="1"
                            value={editFinAmount || ""}
                            onChange={(e) => setEditFinAmount(Number(e.target.value))}
                            className="w-full h-10 px-3 bg-transparent text-xs font-bold text-slate-800 focus:outline-none font-mono"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Keterangan <span className="text-amber-600/70 font-normal normal-case">(Opsional)</span>
                        </label>
                        <input
                          type="text"
                          value={editFinNote}
                          onChange={(e) => setEditFinNote(e.target.value)}
                          placeholder={`Keterangan ${cfg.label.toLowerCase()}...`}
                          className="w-full h-10 px-3.5 bg-white border border-amber-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Alasan Perubahan <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={editFinReason}
                          onChange={(e) => setEditFinReason(e.target.value)}
                          placeholder="Wajib diisi, contoh: Koreksi nominal, Salah input tanggal..."
                          className="w-full h-10 px-3.5 bg-white border border-amber-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                        />
                      </div>
                    </div>

                    {finError && (
                      <div className="rounded-xl bg-rose-50 p-3 text-rose-700 text-xs font-semibold border border-rose-200 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
                        <span>{finError}</span>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => { setEditingFinItem(null); setFinError(""); }}
                        className="px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition-colors"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={savingFin}
                        onClick={() => handleEditFinancialItem(target, kind)}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold transition-all shadow-xs hover:shadow-md disabled:opacity-50 active:scale-95 flex items-center gap-1.5"
                      >
                        {savingFin ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Menyimpan...</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-3.5 h-3.5" />
                            <span>Simpan Perubahan</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Delete Confirmation */}
                {deletingFinId && (() => {
                  const delItem = items.find((p) => p.id === deletingFinId);
                  if (!delItem) return null;
                  return (
                    <div className="p-4 rounded-2xl bg-rose-50/80 border border-rose-200 space-y-3">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-rose-500 text-white flex items-center justify-center">
                          <Trash2 className="w-3.5 h-3.5" />
                        </div>
                        <span className="font-bold text-xs uppercase tracking-wider text-rose-800">
                          Konfirmasi Hapus
                        </span>
                      </div>
                      <p className="text-xs text-rose-700">
                        Hapus catatan {cfg.label.toLowerCase()} <strong>{fmtDate(delItem.tanggal)}</strong> sebesar{" "}
                        <strong>{fmtCurrencyWithZero(delItem.jumlah)}</strong>?
                      </p>
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-rose-700 mb-1">
                          Alasan Penghapusan (opsional)
                        </label>
                        <input
                          type="text"
                          value={deleteFinReason}
                          onChange={(e) => setDeleteFinReason(e.target.value)}
                          placeholder="Contoh: Data duplikat, Salah input..."
                          className="w-full px-3 py-2 bg-white border border-rose-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => { setDeletingFinId(null); setDeleteFinReason(""); }}
                          className="px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition-colors"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={savingFin}
                          onClick={() => handleDeleteFinancialItem(target, kind, deletingFinId, deleteFinReason)}
                          className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs disabled:opacity-50 active:scale-95 flex items-center gap-1.5"
                        >
                          {savingFin ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Menghapus...</span>
                            </>
                          ) : (
                            <>
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Ya, Hapus</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Tab Switcher: Riwayat / Audit Log */}
                <div className="flex items-center gap-1 border-b border-slate-200">
                  <button
                    type="button"
                    onClick={() => setFinTab("riwayat")}
                    className={`px-3 py-2 text-xs font-bold transition-colors border-b-2 ${finTab === "riwayat" ? theme.tabActive : "border-transparent text-slate-500 hover:text-slate-700"}`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5" />
                      Riwayat ({items.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinTab("audit")}
                    className={`px-3 py-2 text-xs font-bold transition-colors border-b-2 ${finTab === "audit" ? "border-amber-500 text-amber-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
                  >
                    <span className="flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5" />
                      Audit Log ({auditItems.length})
                    </span>
                  </button>
                </div>

                {/* Tab: Riwayat */}
                {finTab === "riwayat" && (
                  <div className="space-y-2">
                    {items.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center">
                        <p className="text-xs font-medium text-slate-600">
                          Belum ada riwayat {cfg.label.toLowerCase()}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Gunakan formulir di atas untuk mencatat {cfg.label.toLowerCase()} pertama.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            <tr>
                              <th className="py-2.5 px-3">Tanggal</th>
                              <th className="py-2.5 px-3 text-right">Jumlah</th>
                              <th className="py-2.5 px-3">Keterangan</th>
                              <th className="py-2.5 px-3">Dicatat Oleh</th>
                              <th className="py-2.5 px-2 text-center w-20">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {items.map((item, idx) => (
                              <tr key={item.id || idx} className={`hover:bg-slate-50/60 transition-colors ${editingFinItem?.id === item.id ? "bg-amber-50/50" : ""}`}>
                                <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                                  {fmtDate(item.tanggal)}
                                </td>
                                <td className={`py-2.5 px-3 font-bold text-right whitespace-nowrap ${theme.amountText}`}>
                                  {fmtCurrencyWithZero(item.jumlah)}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">
                                  {item.keterangan || "—"}
                                </td>
                                <td className="py-2.5 px-3 text-slate-500 text-[11px] whitespace-nowrap">
                                  {item.createdBy || "Admin"}
                                </td>
                                <td className="py-2.5 px-2 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => startEditFinancialItem(item)}
                                      className="p-1 rounded-md text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors"
                                      title={`Edit ${cfg.label.toLowerCase()}`}
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => { setDeletingFinId(item.id); setDeleteFinReason(""); setFinError(""); }}
                                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                      title={`Hapus ${cfg.label.toLowerCase()}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Tab: Audit Log */}
                {finTab === "audit" && (
                  <div className="space-y-2">
                    {auditItems.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center">
                        <p className="text-xs font-medium text-slate-600">Belum ada audit log</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Audit log akan muncul saat catatan {cfg.label.toLowerCase()} diedit atau dihapus.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {auditItems.map((audit) => (
                          <div key={audit.id} className={`p-3 rounded-xl border ${audit.action === "DELETE" ? "bg-rose-50/50 border-rose-100" : "bg-amber-50/50 border-amber-100"}`}>
                            <div className="flex items-start justify-between mb-1.5">
                              <div className="flex items-center gap-2">
                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${audit.action === "DELETE" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>
                                  {audit.action === "DELETE" ? "DIHAPUS" : "DIEDIT"}
                                </span>
                                <span className="text-[11px] font-semibold text-slate-700">
                                  {audit.user}
                                </span>
                                {audit.role && (
                                  <span className="text-[10px] text-slate-400 font-medium">
                                    ({audit.role})
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-slate-400 font-medium whitespace-nowrap">
                                {fmtDateTime(audit.tanggal)}
                              </span>
                            </div>

                            <div className="space-y-1 text-[11px]">
                              <div className="flex items-center gap-2">
                                <span className="text-slate-500 font-medium w-16">Sebelum:</span>
                                <span className="font-semibold text-slate-700">
                                  {fmtDate(audit.oldData.tanggal)} — {fmtCurrencyWithZero(audit.oldData.jumlah)}
                                  {audit.oldData.keterangan ? ` (${audit.oldData.keterangan})` : ""}
                                </span>
                              </div>
                              {audit.newData && (
                                <div className="flex items-center gap-2">
                                  <span className="text-slate-500 font-medium w-16">Sesudah:</span>
                                  <span className="font-semibold text-emerald-700">
                                    {fmtDate(audit.newData.tanggal)} — {fmtCurrencyWithZero(audit.newData.jumlah)}
                                    {audit.newData.keterangan ? ` (${audit.newData.keterangan})` : ""}
                                  </span>
                                </div>
                              )}
                              {audit.reason && (
                                <div className="flex items-center gap-2">
                                  <span className="text-slate-500 font-medium w-16">Alasan:</span>
                                  <span className="font-medium text-slate-600 italic">{audit.reason}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setFinancialModal(null)}
                  className="px-5 py-2 border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Lightbox Preview Modal */}
      {previewMedia && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={() => setPreviewMedia(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-slate-900 rounded-2xl overflow-hidden shadow-2xl flex flex-col border border-white/10 w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800/90 border-b border-white/10 text-white">
              <span className="text-xs font-bold truncate pr-2">{previewMedia.title}</span>
              <div className="flex items-center gap-2 flex-shrink-0">
                <a
                  href={previewMedia.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-400 hover:text-blue-300 font-semibold px-2.5 py-1 rounded bg-white/10 transition-colors"
                >
                  Buka Asli ↗
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewMedia(null)}
                  className="text-white/70 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-3 flex items-center justify-center overflow-auto max-h-[calc(90vh-60px)] bg-black/40">
              {previewMedia.isVideo ? (
                <video
                  src={previewMedia.url}
                  controls
                  autoPlay
                  className="max-w-full max-h-[75vh] rounded-lg shadow-md"
                />
              ) : (
                <img
                  src={previewMedia.url}
                  alt={previewMedia.title}
                  className="max-w-full max-h-[75vh] object-contain rounded-lg shadow-md"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DataProjectPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-blue-50/50 p-8 flex items-center justify-center text-slate-500 font-medium">
          Memuat halaman Data Project...
        </div>
      }
    >
      <DataProjectContent />
    </Suspense>
  );
}
