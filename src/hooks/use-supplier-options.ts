"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * Opsi dropdown Perusahaan (dari /api/parameters) dan Vendor per perusahaan
 * (nama pada /api/supplier). Gagal memuat = daftar kosong; pemanggil tetap menampilkan nilai tersimpan.
 */
export function useSupplierOptions(enabled = true) {
  const [companies, setCompanies] = useState<string[]>([]);
  const [vendors, setVendors] = useState<Record<string, string[]>>({});
  const requested = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/parameters", { cache: "no-store", credentials: "include", signal: controller.signal });
        const json: unknown = await res.json().catch(() => null);
        const list = isRecord(json) && isRecord(json.data) ? json.data.perusahaan : null;
        if (res.ok && Array.isArray(list)) setCompanies(list.filter((v): v is string => typeof v === "string"));
      } catch {
        // Dibiarkan kosong.
      }
    })();
    return () => controller.abort();
  }, [enabled]);

  const loadVendors = useCallback(async (company: string) => {
    const key = company.trim();
    if (!key || requested.current.has(key)) return;
    requested.current.add(key);
    try {
      const params = new URLSearchParams({ perusahaan: key, pageSize: "100" });
      const res = await fetch(`/api/supplier?${params}`, { cache: "no-store", credentials: "include" });
      const json: unknown = await res.json().catch(() => null);
      if (!res.ok) throw new Error();
      const rows = isRecord(json) && Array.isArray(json.data) ? json.data : [];
      const names = Array.from(new Set(rows.flatMap((r) => (isRecord(r) && typeof r.name === "string" ? [r.name] : []))));
      setVendors((prev) => ({ ...prev, [key]: names }));
    } catch {
      // Boleh dicoba lagi saat perusahaan dipilih ulang.
      requested.current.delete(key);
    }
  }, []);

  /** Muat ulang vendor satu perusahaan (mis. setelah menambah vendor baru). */
  const reloadVendors = useCallback(async (company: string) => {
    requested.current.delete(company.trim());
    await loadVendors(company);
  }, [loadVendors]);

  return { companies, vendors, loadVendors, reloadVendors };
}
