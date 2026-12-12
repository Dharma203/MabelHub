"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";

import { PhotoThumb } from "@/components/ui/photo-thumb";
import { cn } from "@/lib/utils";

/** Ukuran standar preview foto produk di semua halaman (96px). */
export const PRODUCT_PHOTO_CLASS = "size-24 shrink-0 rounded-md border border-slate-200";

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
  if (!full) return <span className="text-slate-500">Tidak ada foto</span>;

  return (
    <Dialog.Root>
      <Dialog.Trigger
        aria-label={`Perbesar ${alt}`}
        className={cn(
          "inline-flex cursor-zoom-in items-center gap-3 rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
          caption ? "text-xs font-medium text-blue-700 hover:underline" : undefined,
        )}
      >
        <PhotoThumb src={thumb || full} alt={alt} className={PRODUCT_PHOTO_CLASS} />
        {caption}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/70" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[80] -translate-x-1/2 -translate-y-1/2 rounded-lg bg-white p-2 shadow-xl focus:outline-none">
          <Dialog.Title className="sr-only">{alt}</Dialog.Title>
          <Dialog.Description className="sr-only">Pratinjau foto ukuran besar</Dialog.Description>
          {/* eslint-disable-next-line @next/next/no-img-element -- URL storage/data berubah-ubah, tidak cocok untuk next/image */}
          <img src={full} alt={alt} className="max-h-[85dvh] max-w-[90vw] rounded-md object-contain" />
          <Dialog.Close
            aria-label="Tutup"
            title="Tutup"
            className="absolute -top-3 -right-3 grid size-8 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 shadow hover:bg-slate-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <X className="size-4" aria-hidden />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
