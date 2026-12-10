"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSession } from "@/components/session/SessionProvider";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Search,
  RotateCw,
  ExternalLink,
  Wallet,
  BadgePercent,
  CheckCircle2,
  Clock,
  AlertCircle,
  Plus,
  Pencil,
  Trash2,
  X,
  Save,
  Loader2,
  Calendar,
  Sparkles,
  Download,
  Users,
  ArrowUpDown,
  FileText,
} from "lucide-react";
import * as XLSX from "xlsx-js-style";

type FeeItem = {
  id: string;
  tanggal: string;
  jumlah: number;
  keterangan?: string;
  createdAt?: string | Date;
  createdBy?: string;
};

type FeeAuditItem = {
  id: string;
  action: "EDIT" | "DELETE";
  paymentId: string;
  tanggal: string;
  user: string;
  role?: string;
  oldData: { tanggal: string; jumlah: number; keterangan?: string };
  newData?: { tanggal: string; jumlah: number; keterangan?: string };
  reason?: string;
};

type ContractFee = {
  nomorKontrak: string;
  perusahaan?: string;
  bendera?: string;
  instansi?: string;
  namaPengadaan?: string;
  tanggalKontrak?: string;
  nominalKontrak?: number;
  biayaLainnya?: number;
  biayaLainnyaItems?: Array<{ jumlah: number }>;
  pajak?: number;
  pajakItems?: Array<{ jumlah: number }>;
  marketing?: string;
  pic?: string;
  status?: string;
  feePersen?: number;
  feeNominal?: number;
  feeNote?: string;
  feeItems?: FeeItem[];
  feeAudit?: FeeAuditItem[];
};

type SortField =
  | "marketing"
  | "nomorKontrak"
  | "tanggalKontrak"
  | "nominalKontrak"
  | "feeNominal"
  | "feeTerbayar"
  | "sisaFee";

function getTotalBiaya(c: ContractFee): number {
  return Array.isArray(c.biayaLainnyaItems)
    ? c.biayaLainnyaItems.reduce((s, x) => s + (Number(x.jumlah) || 0), 0)
    : Number(c.biayaLainnya) || 0;
}

function getTotalPajak(c: ContractFee): number {
  return Array.isArray(c.pajakItems)
    ? c.pajakItems.reduce((s, x) => s + (Number(x.jumlah) || 0), 0)
    : Number(c.pajak) || 0;
}

function getTargetFee(c: ContractFee): number {
  if (typeof c.feeNominal === "number" && c.feeNominal > 0) return c.feeNominal;
  const nominal = Number(c.nominalKontrak) || 0;
  const persen = Number(c.feePersen) || 0;
  if (nominal > 0 && persen > 0) return Math.round((nominal * persen) / 100);
  return 0;
}

function getTotalFeePaid(c: ContractFee): number {
  if (!Array.isArray(c.feeItems)) return 0;
  return c.feeItems.reduce((s, x) => s + (Number(x.jumlah) || 0), 0);
}

function getFeeStatus(c: ContractFee): "Belum Diatur" | "Lunas" | "Sebagian" | "Belum Cair" {
  const target = getTargetFee(c);
  const paid = getTotalFeePaid(c);
  if (target <= 0 && paid <= 0) return "Belum Diatur";
  if (target > 0 && paid >= target) return "Lunas";
  if (paid > 0) return "Sebagian";
  return "Belum Cair";
}

function fmtDate(d?: string) {
  if (!d) return "—";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function fmtDateTime(d?: string | Date) {
  if (!d) return "—";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return String(d);
  return `${dt.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })} ${dt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} WIB`;
}

function fmtCurrency(n?: number) {
  if (typeof n !== "number" || isNaN(n) || n === 0) return "—";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

function fmtCurrencyWithZero(n?: number) {
  if (typeof n !== "number" || isNaN(n)) return "Rp 0";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

function DataFeeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const salesQuery = searchParams.get("sales") || "";
  const { user, loading: sessionLoading } = useSession();

  const [contracts, setContracts] = useState<ContractFee[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [filterSales, setFilterSales] = useState(salesQuery || "Semua");
  const [filterFeeStatus, setFilterFeeStatus] = useState("Semua");
  const [filterContractStatus, setFilterContractStatus] = useState("Semua");
  const [sortField, setSortField] = useState<SortField>("tanggalKontrak");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [exporting, setExporting] = useState(false);

  // Modal Atur Target Fee
  const [configContract, setConfigContract] = useState<ContractFee | null>(null);
  const [cfgPersen, setCfgPersen] = useState<string>("");
  const [cfgNominal, setCfgNominal] = useState<number>(0);
  const [cfgNote, setCfgNote] = useState("");
  const [savingCfg, setSavingCfg] = useState(false);
  const [cfgError, setCfgError] = useState("");
  const [cfgSuccess, setCfgSuccess] = useState("");

  // Modal Pencatatan Pencairan Fee
  const [feeModalContract, setFeeModalContract] = useState<ContractFee | null>(null);
  const [feeDate, setFeeDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [feeAmount, setFeeAmount] = useState<number>(0);
  const [feeNote, setFeeNote] = useState("");
  const [savingFee, setSavingFee] = useState(false);
  const [feeError, setFeeError] = useState("");
  const [feeSuccess, setFeeSuccess] = useState("");
  const [feeTab, setFeeTab] = useState<"riwayat" | "audit">("riwayat");

  // Edit & Delete Fee Item
  const [editingFeeItem, setEditingFeeItem] = useState<FeeItem | null>(null);
  const [editFeeDate, setEditFeeDate] = useState("");
  const [editFeeAmount, setEditFeeAmount] = useState<number>(0);
  const [editFeeNote, setEditFeeNote] = useState("");
  const [editFeeReason, setEditFeeReason] = useState("");
  const [deletingFeeId, setDeletingFeeId] = useState<string | null>(null);
  const [deleteFeeReason, setDeleteFeeReason] = useState("");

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
  }, [user, sessionLoading, router]);

  async function fetchData() {
    try {
      setLoading(true);
      setError("");
      const res = await fetch("/api/contracts", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data kontrak");
      setContracts(json.data || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  const syncContract = (nomorKontrak: string, patch: Partial<ContractFee>, serverData?: Partial<ContractFee>) => {
    const merged = { ...patch, ...(serverData || {}) };
    setContracts((prev) =>
      prev.map((c) => (c.nomorKontrak === nomorKontrak ? { ...c, ...merged } : c))
    );
    setConfigContract((prev) =>
      prev && prev.nomorKontrak === nomorKontrak ? { ...prev, ...merged } : prev
    );
    setFeeModalContract((prev) =>
      prev && prev.nomorKontrak === nomorKontrak ? { ...prev, ...merged } : prev
    );
  };

  // Ringkasan per Sales / Marketing
  const salesSummary = useMemo(() => {
    const map = new Map<
      string,
      { name: string; count: number; totalKontrak: number; totalFee: number; totalPaid: number }
    >();
    contracts.forEach((c) => {
      const name = c.marketing?.trim() || "Tanpa Sales";
      const cur = map.get(name) || {
        name,
        count: 0,
        totalKontrak: 0,
        totalFee: 0,
        totalPaid: 0,
      };
      cur.count += 1;
      cur.totalKontrak += Number(c.nominalKontrak) || 0;
      cur.totalFee += getTargetFee(c);
      cur.totalPaid += getTotalFeePaid(c);
      map.set(name, cur);
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "id"));
  }, [contracts]);

  const filteredContracts = useMemo(() => {
    return contracts.filter((c) => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const hit =
          c.nomorKontrak?.toLowerCase().includes(q) ||
          c.instansi?.toLowerCase().includes(q) ||
          c.namaPengadaan?.toLowerCase().includes(q) ||
          c.marketing?.toLowerCase().includes(q);
        if (!hit) return false;
      }

      const salesName = c.marketing?.trim() || "Tanpa Sales";
      if (filterSales !== "Semua" && salesName !== filterSales) return false;

      if (filterFeeStatus !== "Semua" && getFeeStatus(c) !== filterFeeStatus) return false;

      if (
        filterContractStatus !== "Semua" &&
        (c.status || "PENAGIHAN") !== filterContractStatus
      ) {
        return false;
      }

      return true;
    });
  }, [contracts, searchTerm, filterSales, filterFeeStatus, filterContractStatus]);

  const sortedContracts = useMemo(() => {
    return [...filteredContracts].sort((a, b) => {
      let valA: string | number = "";
      let valB: string | number = "";
      switch (sortField) {
        case "marketing":
          valA = a.marketing || "";
          valB = b.marketing || "";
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
          valA = Number(a.nominalKontrak) || 0;
          valB = Number(b.nominalKontrak) || 0;
          break;
        case "feeNominal":
          valA = getTargetFee(a);
          valB = getTargetFee(b);
          break;
        case "feeTerbayar":
          valA = getTotalFeePaid(a);
          valB = getTotalFeePaid(b);
          break;
        case "sisaFee":
          valA = Math.max(0, getTargetFee(a) - getTotalFeePaid(a));
          valB = Math.max(0, getTargetFee(b) - getTotalFeePaid(b));
          break;
      }
      if (typeof valA === "number" && typeof valB === "number") {
        return sortDirection === "asc" ? valA - valB : valB - valA;
      }
      const sa = String(valA).toLowerCase();
      const sb = String(valB).toLowerCase();
      if (sa < sb) return sortDirection === "asc" ? -1 : 1;
      if (sa > sb) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredContracts, sortField, sortDirection]);

  const totals = useMemo(() => {
    return sortedContracts.reduce(
      (acc, c) => {
        const target = getTargetFee(c);
        const paid = getTotalFeePaid(c);
        acc.nominal += Number(c.nominalKontrak) || 0;
        acc.targetFee += target;
        acc.paidFee += paid;
        acc.sisaFee += Math.max(0, target - paid);
        return acc;
      },
      { nominal: 0, targetFee: 0, paidFee: 0, sisaFee: 0 }
    );
  }, [sortedContracts]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((p) => (p === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  // ─── Atur Target Fee ───
  const openConfigModal = (c: ContractFee) => {
    setConfigContract(c);
    setCfgPersen(c.feePersen ? String(c.feePersen) : "");
    setCfgNominal(getTargetFee(c));
    setCfgNote(c.feeNote || "");
    setCfgError("");
    setCfgSuccess("");
  };

  const handleSaveConfig = async () => {
    if (!configContract) return;
    const persenNum = cfgPersen ? Number(cfgPersen) : 0;
    if (isNaN(persenNum) || persenNum < 0 || persenNum > 100) {
      setCfgError("Persentase fee harus antara 0% sampai 100%");
      return;
    }
    if (cfgNominal < 0) {
      setCfgError("Nominal fee tidak boleh negatif");
      return;
    }

    setSavingCfg(true);
    setCfgError("");
    setCfgSuccess("");
    try {
      const payload = {
        feePersen: persenNum,
        feeNominal: cfgNominal,
        feeNote: cfgNote.trim(),
      };
      const res = await fetch(
        `/api/contracts/${encodeURIComponent(configContract.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan target fee");

      syncContract(configContract.nomorKontrak, payload, json.data);
      setCfgSuccess("Target fee berhasil disimpan!");
      setTimeout(() => setConfigContract(null), 700);
    } catch (err: unknown) {
      setCfgError(err instanceof Error ? err.message : "Gagal menyimpan target fee");
    } finally {
      setSavingCfg(false);
    }
  };

  // ─── Pencatatan Pencairan Fee ───
  const openFeeModal = (c: ContractFee) => {
    setFeeModalContract(c);
    setFeeDate(new Date().toISOString().split("T")[0]);
    setFeeAmount(0);
    setFeeNote("");
    setFeeError("");
    setFeeSuccess("");
    setEditingFeeItem(null);
    setDeletingFeeId(null);
    setDeleteFeeReason("");
    setFeeTab("riwayat");
  };

  const handleAddFeeItem = async (target: ContractFee) => {
    if (!feeDate) {
      setFeeError("Tanggal pencairan fee wajib diisi");
      return;
    }
    if (!feeAmount || feeAmount <= 0) {
      setFeeError("Jumlah pencairan fee harus lebih dari Rp 0");
      return;
    }

    setSavingFee(true);
    setFeeError("");
    setFeeSuccess("");
    try {
      const newItem: FeeItem = {
        id: `fee_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        tanggal: feeDate,
        jumlah: feeAmount,
        keterangan: feeNote.trim(),
        createdAt: new Date().toISOString(),
        createdBy: user?.fullName || user?.username || "Admin",
      };
      const updatedItems = [...(target.feeItems || []), newItem];

      const res = await fetch(
        `/api/contracts/${encodeURIComponent(target.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ feeItems: updatedItems }),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan pencairan fee");

      syncContract(target.nomorKontrak, { feeItems: updatedItems }, json.data);
      setFeeSuccess("Pencairan fee berhasil dicatat!");
      setFeeAmount(0);
      setFeeNote("");
    } catch (err: unknown) {
      setFeeError(err instanceof Error ? err.message : "Gagal menyimpan pencairan fee");
    } finally {
      setSavingFee(false);
    }
  };

  const startEditFeeItem = (item: FeeItem) => {
    setEditingFeeItem(item);
    setEditFeeDate(item.tanggal);
    setEditFeeAmount(item.jumlah);
    setEditFeeNote(item.keterangan || "");
    setEditFeeReason("");
    setFeeError("");
    setFeeSuccess("");
  };

  const handleEditFeeItem = async (target: ContractFee) => {
    if (!editingFeeItem) return;
    if (!editFeeDate) {
      setFeeError("Tanggal pencairan wajib diisi");
      return;
    }
    if (!editFeeAmount || editFeeAmount <= 0) {
      setFeeError("Jumlah pencairan harus lebih dari Rp 0");
      return;
    }
    if (!editFeeReason.trim()) {
      setFeeError("Alasan perubahan wajib diisi");
      return;
    }

    setSavingFee(true);
    setFeeError("");
    setFeeSuccess("");
    try {
      const updatedItems = (target.feeItems || []).map((item) =>
        item.id === editingFeeItem.id
          ? { ...item, tanggal: editFeeDate, jumlah: editFeeAmount, keterangan: editFeeNote.trim() }
          : item
      );
      const auditEntry: FeeAuditItem = {
        id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        action: "EDIT",
        paymentId: editingFeeItem.id,
        tanggal: new Date().toISOString(),
        user: user?.fullName || user?.username || "Admin",
        role: user?.role || "ADMIN",
        oldData: {
          tanggal: editingFeeItem.tanggal,
          jumlah: editingFeeItem.jumlah,
          keterangan: editingFeeItem.keterangan,
        },
        newData: {
          tanggal: editFeeDate,
          jumlah: editFeeAmount,
          keterangan: editFeeNote.trim(),
        },
        reason: editFeeReason.trim(),
      };
      const updatedAudit = [auditEntry, ...(target.feeAudit || [])];

      const res = await fetch(
        `/api/contracts/${encodeURIComponent(target.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ feeItems: updatedItems, feeAudit: updatedAudit }),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memperbarui pencairan fee");

      syncContract(
        target.nomorKontrak,
        { feeItems: updatedItems, feeAudit: updatedAudit },
        json.data
      );
      setEditingFeeItem(null);
      setFeeSuccess("Pencairan fee berhasil diperbarui.");
    } catch (err: unknown) {
      setFeeError(err instanceof Error ? err.message : "Gagal memperbarui pencairan fee");
    } finally {
      setSavingFee(false);
    }
  };

  const handleDeleteFeeItem = async (target: ContractFee, itemId: string, reason: string = "") => {
    const deleted = (target.feeItems || []).find((p) => p.id === itemId);
    if (!deleted) return;

    setSavingFee(true);
    setFeeError("");
    try {
      const updatedItems = (target.feeItems || []).filter((p) => p.id !== itemId);
      const auditEntry: FeeAuditItem = {
        id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        action: "DELETE",
        paymentId: itemId,
        tanggal: new Date().toISOString(),
        user: user?.fullName || user?.username || "Admin",
        role: user?.role || "ADMIN",
        oldData: {
          tanggal: deleted.tanggal,
          jumlah: deleted.jumlah,
          keterangan: deleted.keterangan,
        },
        reason: reason.trim() || undefined,
      };
      const updatedAudit = [auditEntry, ...(target.feeAudit || [])];

      const res = await fetch(
        `/api/contracts/${encodeURIComponent(target.nomorKontrak)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ feeItems: updatedItems, feeAudit: updatedAudit }),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menghapus pencairan fee");

      syncContract(
        target.nomorKontrak,
        { feeItems: updatedItems, feeAudit: updatedAudit },
        json.data
      );
      setDeletingFeeId(null);
      setDeleteFeeReason("");
      setFeeSuccess("Catatan pencairan fee berhasil dihapus.");
    } catch (err: unknown) {
      setFeeError(err instanceof Error ? err.message : "Gagal menghapus pencairan fee");
    } finally {
      setSavingFee(false);
    }
  };

  const handleExportExcel = () => {
    if (sortedContracts.length === 0) return;
    setExporting(true);
    try {
      const rows = sortedContracts.map((c, idx) => {
        const target = getTargetFee(c);
        const paid = getTotalFeePaid(c);
        const sisa = Math.max(0, target - paid);
        return {
          No: idx + 1,
          "Sales / Marketing": c.marketing || "Tanpa Sales",
          "No. Kontrak": c.nomorKontrak,
          Instansi: c.instansi || "-",
          "Nama Pengadaan": c.namaPengadaan || "-",
          "Tgl Kontrak": c.tanggalKontrak || "-",
          "Nilai Kontrak (Rp)": Number(c.nominalKontrak) || 0,
          "Biaya Lainnya (Rp)": getTotalBiaya(c),
          "Pajak (Rp)": getTotalPajak(c),
          "Fee (%)": Number(c.feePersen) || 0,
          "Target Fee (Rp)": target,
          "Fee Dicairkan (Rp)": paid,
          "Sisa Fee (Rp)": sisa,
          "Status Fee": getFeeStatus(c),
          "Status Kontrak": c.status || "PENAGIHAN",
          "Catatan Fee": c.feeNote || "-",
        };
      });
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = [
        { wch: 5 },
        { wch: 20 },
        { wch: 24 },
        { wch: 28 },
        { wch: 32 },
        { wch: 14 },
        { wch: 20 },
        { wch: 18 },
        { wch: 18 },
        { wch: 10 },
        { wch: 18 },
        { wch: 18 },
        { wch: 18 },
        { wch: 15 },
        { wch: 16 },
        { wch: 28 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, "Data Fee Sales");
      const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
      const blob = new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `data_fee_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  if (sessionLoading || loading) {
    return (
      <div className="flex w-full min-h-[400px] items-center justify-center p-8 text-slate-500 font-medium">
        <div className="flex items-center gap-3 bg-white px-6 py-4 rounded-2xl shadow-sm border border-slate-200">
          <RotateCw className="w-5 h-5 animate-spin text-blue-600" />
          <span>Memuat data fee sales...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-blue-50/50 p-4 md:p-6 lg:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
              Data Fee Sales
            </h1>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-blue-100/80 text-blue-700 border border-blue-200/60">
              {sortedContracts.length} kontrak
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Kelola target &amp; pencairan fee untuk setiap kontrak masing-masing sales, terhubung langsung ke Data Project.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting || sortedContracts.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-xs transition-all active:scale-95 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{exporting ? "Mengekspor..." : "Ekspor Excel"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setRefreshing(true);
              fetchData();
            }}
            disabled={refreshing}
            className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-300 shadow-xs transition-all active:scale-95 disabled:opacity-50"
            title="Segarkan Data"
          >
            <RotateCw className={`w-4 h-4 ${refreshing ? "animate-spin text-blue-600" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 p-4 text-rose-600 text-sm font-semibold border border-rose-200 flex items-center gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
            Total Nilai Kontrak
          </span>
          <span className="text-lg font-extrabold text-slate-900">
            {fmtCurrencyWithZero(totals.nominal)}
          </span>
        </div>
        <div className="bg-white rounded-2xl border border-indigo-200/80 p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block mb-1">
            Total Target Fee Sales
          </span>
          <span className="text-lg font-extrabold text-indigo-700">
            {fmtCurrencyWithZero(totals.targetFee)}
          </span>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200/80 p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block mb-1">
            Total Fee Dicairkan
          </span>
          <span className="text-lg font-extrabold text-emerald-700">
            {fmtCurrencyWithZero(totals.paidFee)}
          </span>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200/80 p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 block mb-1">
            Total Sisa Fee
          </span>
          <span className="text-lg font-extrabold text-rose-600">
            {fmtCurrencyWithZero(totals.sisaFee)}
          </span>
        </div>
      </div>

      {/* Quick Sales Tabs (masing-masing sales) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
            <Users className="w-4 h-4 text-blue-600" />
            <span>Kontrak per Sales / Marketing</span>
          </div>
          {filterSales !== "Semua" && (
            <Link
              href={`/data-project?marketing=${encodeURIComponent(filterSales)}`}
              className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-800 hover:underline"
            >
              <span>Buka semua kontrak {filterSales} di Data Project</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilterSales("Semua")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap border ${
              filterSales === "Semua"
                ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            Semua Sales ({contracts.length})
          </button>
          {salesSummary.map((s) => {
            const active = filterSales === s.name;
            return (
              <button
                key={s.name}
                type="button"
                onClick={() => setFilterSales(s.name)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap border flex items-center gap-2 ${
                  active
                    ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span>{s.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                    active ? "bg-white/20 text-white" : "bg-blue-50 text-blue-700"
                  }`}
                >
                  {s.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div className="lg:col-span-2">
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
            PENCARIAN
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
            <input
              type="text"
              placeholder="Cari no kontrak, instansi, pengadaan, sales..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
            STATUS FEE
          </label>
          <select
            value={filterFeeStatus}
            onChange={(e) => setFilterFeeStatus(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="Semua">Semua</option>
            <option value="Belum Diatur">Belum Diatur</option>
            <option value="Belum Cair">Belum Cair</option>
            <option value="Sebagian">Sebagian</option>
            <option value="Lunas">Lunas</option>
          </select>
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 block">
            STATUS KONTRAK
          </label>
          <select
            value={filterContractStatus}
            onChange={(e) => setFilterContractStatus(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="Semua">Semua</option>
            <option value="PENAGIHAN">PENAGIHAN</option>
            <option value="DONE PROJECT">DONE PROJECT</option>
            <option value="PENDING">PENDING</option>
            <option value="CANCEL">CANCEL</option>
          </select>
        </div>

        <div>
          <button
            type="button"
            onClick={() => {
              setSearchTerm("");
              setFilterSales("Semua");
              setFilterFeeStatus("Semua");
              setFilterContractStatus("Semua");
            }}
            className="w-full py-2 px-3 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-bold transition-all"
          >
            Reset Filter
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs md:text-sm">
            <thead className="bg-slate-50/90 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3.5 px-3 text-center font-bold text-[11px] uppercase w-12 text-slate-400">
                  NO
                </th>
                <th
                  onClick={() => handleSort("marketing")}
                  className="py-3.5 px-3.5 font-bold text-[11px] uppercase cursor-pointer hover:text-blue-600 select-none whitespace-nowrap"
                >
                  <div className="flex items-center gap-1.5">
                    <span>SALES / MARKETING</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("nomorKontrak")}
                  className="py-3.5 px-3.5 font-bold text-[11px] uppercase cursor-pointer hover:text-blue-600 select-none whitespace-nowrap"
                >
                  <div className="flex items-center gap-1.5">
                    <span>NO. KONTRAK (LINK)</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th className="py-3.5 px-3.5 font-bold text-[11px] uppercase">
                  INSTANSI &amp; PENGADAAN
                </th>
                <th
                  onClick={() => handleSort("nominalKontrak")}
                  className="py-3.5 px-3.5 font-bold text-[11px] uppercase cursor-pointer hover:text-blue-600 select-none text-right whitespace-nowrap"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>NILAI KONTRAK</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("feeNominal")}
                  className="py-3.5 px-3.5 font-bold text-[11px] uppercase cursor-pointer hover:text-blue-600 select-none text-right whitespace-nowrap"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>TARGET FEE</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("feeTerbayar")}
                  className="py-3.5 px-3.5 font-bold text-[11px] uppercase cursor-pointer hover:text-blue-600 select-none text-right whitespace-nowrap"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>FEE DICAIRKAN</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort("sisaFee")}
                  className="py-3.5 px-3.5 font-bold text-[11px] uppercase cursor-pointer hover:text-blue-600 select-none text-right whitespace-nowrap"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>SISA FEE</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th className="py-3.5 px-3.5 font-bold text-[11px] uppercase text-center whitespace-nowrap">
                  STATUS FEE
                </th>
                <th className="py-3.5 px-3 text-center font-bold text-[11px] uppercase whitespace-nowrap">
                  AKSI
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedContracts.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-16 text-center text-slate-400 font-medium">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <FileText className="w-8 h-8 text-slate-300" />
                      <span>Tidak ada data kontrak yang sesuai filter.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                sortedContracts.map((c, idx) => {
                  const targetFee = getTargetFee(c);
                  const paidFee = getTotalFeePaid(c);
                  const sisaFee = Math.max(0, targetFee - paidFee);
                  const feeStatus = getFeeStatus(c);
                  const salesName = c.marketing?.trim() || "Tanpa Sales";

                  return (
                    <tr key={c.nomorKontrak} className="hover:bg-blue-50/40 transition-colors">
                      <td className="py-4 px-3 text-center text-xs font-semibold text-slate-400">
                        {idx + 1}
                      </td>

                      {/* SALES / MARKETING (link ke kontrak sales) */}
                      <td className="py-4 px-3.5 whitespace-nowrap">
                        <Link
                          href={
                            c.marketing
                              ? `/data-project?marketing=${encodeURIComponent(c.marketing)}`
                              : "/data-project"
                          }
                          className="inline-flex items-center gap-1.5 font-bold text-slate-800 hover:text-blue-600 transition-colors"
                          title={`Lihat semua kontrak ${salesName} di Data Project`}
                        >
                          <span>{salesName}</span>
                          <ExternalLink className="w-3 h-3 text-slate-400" />
                        </Link>
                        {c.bendera && (
                          <span className="block text-[10px] text-slate-400 font-medium">
                            {c.bendera}
                          </span>
                        )}
                      </td>

                      {/* NO KONTRAK (link ke kontrak di Data Project) */}
                      <td className="py-4 px-3.5 whitespace-nowrap">
                        <Link
                          href={`/data-project?nomorKontrak=${encodeURIComponent(c.nomorKontrak)}`}
                          className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-lg transition-colors"
                          title="Buka kontrak ini di Data Project"
                        >
                          <span>{c.nomorKontrak}</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                        <span className="block text-[10px] text-slate-400 mt-1">
                          {fmtDate(c.tanggalKontrak)}
                        </span>
                      </td>

                      {/* INSTANSI & PENGADAAN */}
                      <td className="py-4 px-3.5 max-w-xs">
                        <div className="font-semibold text-slate-900 truncate" title={c.instansi}>
                          {c.instansi || "—"}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate" title={c.namaPengadaan}>
                          {c.namaPengadaan || "—"}
                        </div>
                      </td>

                      {/* NILAI KONTRAK */}
                      <td className="py-4 px-3.5 text-right whitespace-nowrap font-bold text-slate-800">
                        {fmtCurrency(c.nominalKontrak)}
                      </td>

                      {/* TARGET FEE */}
                      <td className="py-4 px-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <div>
                            <div className={`font-bold ${targetFee > 0 ? "text-indigo-700" : "text-slate-400"}`}>
                              {fmtCurrency(targetFee)}
                            </div>
                            {(c.feePersen || 0) > 0 && (
                              <span className="text-[10px] font-semibold text-indigo-500 block">
                                {c.feePersen}% dari kontrak
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => openConfigModal(c)}
                            className="p-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-600 hover:text-white transition-all"
                            title="Atur Target Fee (% / Rp)"
                          >
                            <BadgePercent className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      {/* FEE DICAIRKAN */}
                      <td className="py-4 px-3.5 text-right whitespace-nowrap">
                        <div className={`font-bold ${paidFee > 0 ? "text-emerald-700" : "text-slate-400"}`}>
                          {fmtCurrency(paidFee)}
                        </div>
                        {c.feeItems && c.feeItems.length > 0 && (
                          <span className="text-[10px] text-slate-400 font-medium block">
                            {c.feeItems.length}x cair
                          </span>
                        )}
                      </td>

                      {/* SISA FEE */}
                      <td className="py-4 px-3.5 text-right whitespace-nowrap">
                        {feeStatus === "Lunas" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Lunas
                          </span>
                        ) : (
                          <span className={`font-bold ${sisaFee > 0 ? "text-rose-600" : "text-slate-400"}`}>
                            {fmtCurrency(sisaFee)}
                          </span>
                        )}
                      </td>

                      {/* STATUS FEE */}
                      <td className="py-4 px-3.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            feeStatus === "Lunas"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : feeStatus === "Sebagian"
                                ? "bg-blue-50 text-blue-700 border-blue-200"
                                : feeStatus === "Belum Cair"
                                  ? "bg-amber-50 text-amber-700 border-amber-200"
                                  : "bg-slate-100 text-slate-500 border-slate-200"
                          }`}
                        >
                          {feeStatus === "Lunas" ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          <span>{feeStatus}</span>
                        </span>
                      </td>

                      {/* AKSI */}
                      <td className="py-4 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => openFeeModal(c)}
                            className="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white transition-all shadow-2xs"
                            title="Catat & Lihat Pencairan Fee"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openConfigModal(c)}
                            className="p-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white transition-all shadow-2xs"
                            title="Atur Target Fee"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <Link
                            href={`/data-project?nomorKontrak=${encodeURIComponent(c.nomorKontrak)}`}
                            className="p-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white transition-all shadow-2xs"
                            title="Buka Kontrak di Data Project"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Atur Target Fee */}
      {configContract && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-indigo-50/50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center">
                  <BadgePercent className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Atur Target Fee Sales</h3>
                  <p className="text-xs text-slate-500 font-mono">
                    {configContract.nomorKontrak} • {configContract.marketing || "Tanpa Sales"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setConfigContract(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs sm:text-sm">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                <span className="text-slate-500 font-semibold">Nilai Kontrak</span>
                <span className="font-extrabold text-slate-900">
                  {fmtCurrencyWithZero(configContract.nominalKontrak)}
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Persentase Fee (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={cfgPersen}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCfgPersen(val);
                    const p = Number(val) || 0;
                    const nom = Number(configContract.nominalKontrak) || 0;
                    if (nom > 0) setCfgNominal(Math.round((nom * p) / 100));
                  }}
                  placeholder="Contoh: 2.5"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Nominal Target Fee (Rp)
                </label>
                <div className="relative flex items-center bg-white border border-slate-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-500">
                  <span className="px-3 h-10 bg-slate-100 border-r border-slate-200 text-xs font-bold text-slate-600 flex items-center">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={cfgNominal > 0 ? cfgNominal.toLocaleString("id-ID") : ""}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      const num = digits ? parseInt(digits, 10) : 0;
                      setCfgNominal(num);
                      const nom = Number(configContract.nominalKontrak) || 0;
                      if (nom > 0) {
                        setCfgPersen(String(Math.round((num / nom) * 10000) / 100));
                      }
                    }}
                    placeholder="0"
                    className="w-full h-10 px-3 bg-transparent font-bold text-slate-800 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Catatan Fee (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={cfgNote}
                  onChange={(e) => setCfgNote(e.target.value)}
                  placeholder="Contoh: Skema fee 2% setelah pelunasan..."
                  className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
                />
              </div>

              {cfgError && (
                <div className="rounded-xl bg-rose-50 p-3 text-rose-700 text-xs font-semibold border border-rose-200">
                  {cfgError}
                </div>
              )}
              {cfgSuccess && (
                <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700 text-xs font-semibold border border-emerald-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{cfgSuccess}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setConfigContract(null)}
                className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingCfg}
                onClick={handleSaveConfig}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 disabled:opacity-50"
              >
                {savingCfg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Simpan Target Fee</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pencatatan Pencairan Fee */}
      {feeModalContract && (() => {
        const target = feeModalContract;
        const targetFee = getTargetFee(target);
        const paidFee = getTotalFeePaid(target);
        const sisaFee = Math.max(0, targetFee - paidFee);
        const feeItems = target.feeItems || [];
        const feeAudit = target.feeAudit || [];

        return (
          <div className="fixed inset-0 z-[55] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-emerald-50/50">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">Pencatatan Pencairan Fee</h3>
                    <p className="text-xs text-slate-500 font-mono">
                      {target.nomorKontrak} • {target.marketing || "Tanpa Sales"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setFeeModalContract(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="overflow-y-auto p-6 space-y-5 text-xs sm:text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">
                      Target Fee
                    </span>
                    <span className="text-base font-extrabold text-slate-900">
                      {fmtCurrencyWithZero(targetFee)}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <span className="text-[10px] font-bold uppercase text-emerald-700 block mb-0.5">
                      Sudah Dicairkan
                    </span>
                    <span className="text-base font-extrabold text-emerald-700">
                      {fmtCurrencyWithZero(paidFee)}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-100">
                    <span className="text-[10px] font-bold uppercase text-rose-700 block mb-0.5">
                      Sisa Fee
                    </span>
                    <span className="text-base font-extrabold text-rose-600">
                      {fmtCurrencyWithZero(sisaFee)}
                    </span>
                  </div>
                </div>

                {/* Form Tambah Pencairan Fee */}
                <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                        <Plus className="w-4 h-4" />
                      </div>
                      <span className="font-bold text-xs uppercase tracking-wider text-slate-800">
                        Tambah Pencairan Fee
                      </span>
                    </div>
                    {sisaFee > 0 && (
                      <button
                        type="button"
                        onClick={() => setFeeAmount(sisaFee)}
                        className="text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg flex items-center gap-1"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Cairkan Sisa: {fmtCurrencyWithZero(sisaFee)}</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                        Tanggal <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative flex items-center bg-slate-50 border border-slate-200 rounded-xl overflow-hidden">
                        <Calendar className="w-4 h-4 text-slate-400 ml-3 mr-2" />
                        <input
                          type="date"
                          value={feeDate}
                          onChange={(e) => setFeeDate(e.target.value)}
                          className="w-full h-10 pr-3 bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                        Jumlah (Rp) <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative flex items-center bg-slate-50 border border-slate-200 rounded-xl overflow-hidden">
                        <span className="px-3 h-10 bg-slate-100 border-r border-slate-200 text-xs font-bold text-slate-600 flex items-center">
                          Rp
                        </span>
                        <input
                          type="number"
                          min="1"
                          value={feeAmount || ""}
                          onChange={(e) => setFeeAmount(Number(e.target.value))}
                          placeholder="0"
                          className="w-full h-10 px-3 bg-transparent text-xs font-bold text-slate-800 focus:outline-none font-mono"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                        Keterangan (Opsional)
                      </label>
                      <input
                        type="text"
                        value={feeNote}
                        onChange={(e) => setFeeNote(e.target.value)}
                        placeholder="Contoh: Pencairan tahap 1, Transfer BCA..."
                        className="w-full h-10 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none"
                      />
                    </div>
                  </div>

                  {feeError && !editingFeeItem && (
                    <div className="rounded-xl bg-rose-50 p-3 text-rose-700 text-xs font-semibold border border-rose-200">
                      {feeError}
                    </div>
                  )}
                  {feeSuccess && !editingFeeItem && (
                    <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700 text-xs font-semibold border border-emerald-200">
                      {feeSuccess}
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingFee}
                      onClick={() => handleAddFeeItem(target)}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {savingFee && !editingFeeItem ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Simpan Pencairan</span>
                    </button>
                  </div>
                </div>

                {/* Inline Edit Form */}
                {editingFeeItem && (
                  <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs uppercase text-amber-900">
                        Edit Pencairan Fee
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingFeeItem(null)}
                        className="text-xs font-bold text-amber-800 underline"
                      >
                        Batal
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="date"
                        value={editFeeDate}
                        onChange={(e) => setEditFeeDate(e.target.value)}
                        className="h-9 px-3 bg-white border border-amber-200 rounded-xl text-xs font-semibold"
                      />
                      <input
                        type="number"
                        min="1"
                        value={editFeeAmount || ""}
                        onChange={(e) => setEditFeeAmount(Number(e.target.value))}
                        className="h-9 px-3 bg-white border border-amber-200 rounded-xl text-xs font-bold font-mono"
                      />
                      <input
                        type="text"
                        value={editFeeNote}
                        onChange={(e) => setEditFeeNote(e.target.value)}
                        placeholder="Keterangan..."
                        className="sm:col-span-2 h-9 px-3 bg-white border border-amber-200 rounded-xl text-xs"
                      />
                      <input
                        type="text"
                        value={editFeeReason}
                        onChange={(e) => setEditFeeReason(e.target.value)}
                        placeholder="Alasan perubahan (wajib)..."
                        className="sm:col-span-2 h-9 px-3 bg-white border border-amber-200 rounded-xl text-xs"
                      />
                    </div>
                    {feeError && (
                      <div className="text-rose-700 text-xs font-semibold">{feeError}</div>
                    )}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingFee}
                        onClick={() => handleEditFeeItem(target)}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold"
                      >
                        Simpan Perubahan
                      </button>
                    </div>
                  </div>
                )}

                {/* Delete Confirmation */}
                {deletingFeeId && (() => {
                  const del = feeItems.find((x) => x.id === deletingFeeId);
                  if (!del) return null;
                  return (
                    <div className="p-4 rounded-2xl bg-rose-50/80 border border-rose-200 space-y-2.5">
                      <p className="text-xs text-rose-700">
                        Hapus pencairan <strong>{fmtDate(del.tanggal)}</strong> sebesar{" "}
                        <strong>{fmtCurrencyWithZero(del.jumlah)}</strong>?
                      </p>
                      <input
                        type="text"
                        value={deleteFeeReason}
                        onChange={(e) => setDeleteFeeReason(e.target.value)}
                        placeholder="Alasan penghapusan (opsional)..."
                        className="w-full px-3 py-2 bg-white border border-rose-200 rounded-xl text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setDeletingFeeId(null)}
                          className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={savingFee}
                          onClick={() => handleDeleteFeeItem(target, deletingFeeId, deleteFeeReason)}
                          className="px-4 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-bold"
                        >
                          Ya, Hapus
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Tabs Riwayat / Audit */}
                <div className="flex items-center gap-1 border-b border-slate-200">
                  <button
                    type="button"
                    onClick={() => setFeeTab("riwayat")}
                    className={`px-3 py-2 text-xs font-bold border-b-2 ${
                      feeTab === "riwayat"
                        ? "border-emerald-600 text-emerald-700"
                        : "border-transparent text-slate-500"
                    }`}
                  >
                    Riwayat ({feeItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeeTab("audit")}
                    className={`px-3 py-2 text-xs font-bold border-b-2 ${
                      feeTab === "audit"
                        ? "border-amber-500 text-amber-700"
                        : "border-transparent text-slate-500"
                    }`}
                  >
                    Audit Log ({feeAudit.length})
                  </button>
                </div>

                {feeTab === "riwayat" ? (
                  feeItems.length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                      Belum ada riwayat pencairan fee.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                          <tr>
                            <th className="py-2 px-3">Tanggal</th>
                            <th className="py-2 px-3 text-right">Jumlah</th>
                            <th className="py-2 px-3">Keterangan</th>
                            <th className="py-2 px-3">Oleh</th>
                            <th className="py-2 px-2 text-center">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {feeItems.map((item) => (
                            <tr key={item.id}>
                              <td className="py-2.5 px-3 font-semibold">{fmtDate(item.tanggal)}</td>
                              <td className="py-2.5 px-3 text-right font-bold text-emerald-700">
                                {fmtCurrencyWithZero(item.jumlah)}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">{item.keterangan || "—"}</td>
                              <td className="py-2.5 px-3 text-slate-500 text-[11px]">
                                {item.createdBy || "Admin"}
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => startEditFeeItem(item)}
                                    className="p-1 text-slate-400 hover:text-amber-600"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeletingFeeId(item.id)}
                                    className="p-1 text-slate-400 hover:text-rose-600"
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
                  )
                ) : feeAudit.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                    Belum ada audit log pencairan fee.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {feeAudit.map((audit) => (
                      <div
                        key={audit.id}
                        className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                          audit.action === "DELETE"
                            ? "bg-rose-50/50 border-rose-100"
                            : "bg-amber-50/50 border-amber-100"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800">
                            [{audit.action === "DELETE" ? "DIHAPUS" : "DIEDIT"}] {audit.user}
                          </span>
                          <span className="text-slate-400">{fmtDateTime(audit.tanggal)}</span>
                        </div>
                        <div>
                          Sebelum: {fmtDate(audit.oldData.tanggal)} — {fmtCurrencyWithZero(audit.oldData.jumlah)}
                        </div>
                        {audit.newData && (
                          <div className="text-emerald-700 font-semibold">
                            Sesudah: {fmtDate(audit.newData.tanggal)} — {fmtCurrencyWithZero(audit.newData.jumlah)}
                          </div>
                        )}
                        {audit.reason && <div className="italic text-slate-600">Alasan: {audit.reason}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 bg-slate-50/70">
                <Link
                  href={`/data-project?nomorKontrak=${encodeURIComponent(target.nomorKontrak)}`}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-800"
                >
                  <span>Buka di Data Project</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => setFeeModalContract(null)}
                  className="px-5 py-2 border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default function DataFeePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-blue-50/50 p-8 flex items-center justify-center text-slate-500 font-medium">
          Memuat halaman Data Fee...
        </div>
      }
    >
      <DataFeeContent />
    </Suspense>
  );
}
