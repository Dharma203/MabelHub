"use client";

import { useEffect, useRef, useState } from "react";

import { preparePhoto, uploadPhoto } from "@/lib/eproc-photo-client";
import { MAX_BRAND_PHOTO_BYTES } from "@/lib/eproc-product-fields";

import type { BrandPhotos } from "./product-details-table";

const MAX_SOURCE_PHOTO_BYTES = 15 * 1024 * 1024;

type PhotoResponse = {
  brandPhotos?: Record<string, string>;
  brandThumbs?: Record<string, string>;
  adminPhotos?: Record<string, string>;
  adminThumbs?: Record<string, string>;
  error?: string;
};

/**
 * Foto per merek untuk satu request (`base` = /api/e-procurement/requests/<id>): dimuat saat `enabled`,
 * dan `pick` membuka pemilih file lalu mengganti foto merek itu. Render `input` sekali di halaman.
 */
export function useBrandPhotos(base: string, enabled: boolean, notify: (m: string, tone?: "success" | "error") => void) {
  const [photos, setPhotos] = useState<BrandPhotos>({ full: {}, thumb: {} });
  const [adminPhotos, setAdminPhotos] = useState<BrandPhotos>({ full: {}, thumb: {} });
  const [photoBusy, setPhotoBusy] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef<{ brand: string; label: string; admin: boolean } | null>(null);

  useEffect(() => {
    if (!enabled || !base) return;
    const c = new AbortController();
    fetch(`${base}/brand-photos`, { credentials: "include", cache: "no-store", signal: c.signal })
      .then((r) => r.json().catch(() => ({})))
      .then((j: PhotoResponse) => {
        setPhotos({ full: j.brandPhotos ?? {}, thumb: j.brandThumbs ?? {} });
        setAdminPhotos({ full: j.adminPhotos ?? {}, thumb: j.adminThumbs ?? {} });
      })
      .catch(() => null);
    return () => c.abort();
  }, [enabled, base]);

  const open = (brand: string, label: string, admin: boolean) => {
    target.current = { brand, label, admin };
    fileRef.current?.click();
  };
  const pick = (brand: string, label: string) => open(brand, label, false);
  const pickAdmin = (brand: string, label: string) => open(brand, label, true);

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const t = target.current;
    if (!file || !t) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return notify("Foto harus berformat JPG, PNG, atau WebP", "error");
    if (file.size > MAX_SOURCE_PHOTO_BYTES) return notify("Ukuran foto maksimal 15 MB", "error");
    setPhotoBusy(t.admin ? `admin:${t.brand}` : t.brand);
    try {
      const prepared = await preparePhoto(file);
      if (prepared.foto.size > MAX_BRAND_PHOTO_BYTES) return notify("Foto masih lebih dari 2 MB setelah diperkecil. Pilih foto lain", "error");
      const upload = await uploadPhoto(prepared);
      const res = await fetch(`${base}/brand-photos`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand: t.brand, upload, ...(t.admin ? { scope: "admin" } : {}) }),
      });
      const json = (await res.json().catch(() => ({}))) as PhotoResponse;
      if (!res.ok) throw new Error(json.error ?? "Gagal mengganti foto");
      setPhotos({ full: json.brandPhotos ?? {}, thumb: json.brandThumbs ?? {} });
      setAdminPhotos({ full: json.adminPhotos ?? {}, thumb: json.adminThumbs ?? {} });
      notify(`Foto ${t.label} diganti`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Gagal mengganti foto", "error");
    } finally {
      setPhotoBusy("");
    }
  };

  const input = <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Pilih foto produk" onChange={(e) => void onChange(e)} />;
  return { photos, adminPhotos, photoBusy, pick, pickAdmin, input };
}
