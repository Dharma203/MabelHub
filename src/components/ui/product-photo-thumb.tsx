"use client";

import { useState, type ReactNode } from "react";
import { Download, X } from "lucide-react";
import { Dialog } from "radix-ui";

import { PhotoState, PhotoThumb } from "@/components/ui/photo-thumb";
import { cn } from "@/lib/utils";

/** Ukuran standar preview foto produk di semua halaman (96px). */
export const PRODUCT_PHOTO_CLASS =
  "size-24 shrink-0 rounded-md border border-slate-200";

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** `alt` seperti "foto produk Epson" menjadi judul "Epson". */
function photoTitle(alt: string) {
  return (
    alt.replace(/^foto\s+(produk|katalog)?\s*/i, "").trim() || "Foto produk"
  );
}

function fileBaseName(title: string) {
  return title.replace(/[\\/:*?"<>|]+/g, "").trim() || "Foto produk";
}

async function fetchBlob(src: string): Promise<Blob> {
  const res = await fetch(src);
  if (!res.ok) throw new Error(String(res.status));
  return res.blob();
}

/** data: dan path lama (satu domain) diambil langsung; lainnya lewat server, karena penyaji foto me-redirect ke storage lintas domain (CORS). */
const loadBlob = (url: string) =>
  url.startsWith("data:") || (url.startsWith("/") && !url.startsWith("/api/")) ? fetchBlob(url) : fetchBlob(`/api/e-procurement/photo-download?url=${encodeURIComponent(url)}`);

function formatSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Foto produk: thumbnail berukuran standar; klik membuka foto penuh di popup.
 * `full` dan `thumb` berupa URL penyaji storage, path lama, atau Base64 lama.
 */
export function ProductPhotoThumb({
  full,
  thumb,
  alt,
  caption,
}: {
  full?: string;
  thumb?: string;
  alt: string;
  /** Teks tautan di samping thumbnail. */
  caption?: ReactNode;
}) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<{ src: string; state: "loaded" | "failed" } | null>(null);
  const title = photoTitle(alt);

  if (!full) return <span className="text-slate-500">Tidak ada foto</span>;
  const url = full;

  /** Ambil foto sekali saat popup dibuka: ukuran file ditampilkan dan dipakai ulang untuk unduh. */
  function handleOpenChange(open: boolean) {
    if (!open || blob) return;
    loadBlob(url)
      .then(setBlob)
      .catch(() => undefined);
  }

  /** Unduh langsung ke perangkat. Foto storage lintas domain diambil lewat server (CORS), tanpa membuka tab baru. */
  async function handleDownload() {
    let file = blob;
    if (!file) {
      try {
        file = await loadBlob(url);
        setBlob(file);
      } catch {
        setFailed(true);
        return;
      }
    }
    setFailed(false);
    const href = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = href;
    a.download = `${fileBaseName(title)}.${EXTENSIONS[file.type] ?? "jpg"}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(href);
  }

  return (
    <Dialog.Root onOpenChange={handleOpenChange}>
      <Dialog.Trigger
        aria-label={`Perbesar ${alt}`}
        className={cn(
          "inline-flex cursor-zoom-in items-center gap-3 rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
          caption
            ? "text-xs font-medium text-blue-700 hover:underline"
            : undefined,
        )}
      >
        <PhotoThumb
          src={thumb || full}
          alt={alt}
          className={PRODUCT_PHOTO_CLASS}
        />
        {caption}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/60" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[80] flex max-h-[94dvh] w-[min(92vw,56rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-white shadow-xl focus:outline-none">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <Dialog.Title className="min-w-0 truncate text-base font-bold text-slate-900">
              {title}
            </Dialog.Title>
            <Dialog.Close
              aria-label="Tutup"
              title="Tutup"
              className="grid size-9 shrink-0 place-items-center rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            Pratinjau foto ukuran besar
          </Dialog.Description>
          <div className="min-h-0 flex-1 p-6 pb-4">
            <div className="relative flex h-full min-h-48 justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              {view?.src === full && view.state === "failed" ? null : (
                // eslint-disable-next-line @next/next/no-img-element -- URL storage/data berubah-ubah, tidak cocok untuk next/image
                <img
                  ref={(el) => {
                    if (el?.complete && el.naturalWidth > 0 && view?.src !== full) setView({ src: full, state: "loaded" });
                  }}
                  src={full}
                  alt={alt}
                  onLoad={() => setView({ src: full, state: "loaded" })}
                  onError={() => setView({ src: full, state: "failed" })}
                  className="max-h-[70dvh] max-w-full object-contain"
                />
              )}
              {view?.src !== full || view.state === "failed" ? <PhotoState failed={view?.state === "failed"} className="absolute inset-0 text-xs" /> : null}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 px-6 pb-5">
            <span className="text-xs font-medium text-slate-500">
              {failed ? "Gagal mengunduh, coba lagi" : blob ? formatSize(blob.size) : ""}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownload()}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Download className="size-4" aria-hidden />
                Unduh
              </button>
              <Dialog.Close className="inline-flex h-9 items-center justify-center rounded-md px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                Tutup
              </Dialog.Close>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
