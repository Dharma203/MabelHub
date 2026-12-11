"use client";

import type { MouseEvent, ReactNode } from "react";

import { PhotoThumb } from "@/components/ui/photo-thumb";
import { cn } from "@/lib/utils";

/** Browser menolak membuka data: URL di tab baru, jadi Base64 lama dibuka sebagai blob. */
function openDataUrl(event: MouseEvent, dataUrl: string) {
  const match = /^data:([^;,]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return;
  event.preventDefault();
  const bytes = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0));
  window.open(URL.createObjectURL(new Blob([bytes], { type: match[1] })), "_blank", "noopener");
}

/**
 * Foto produk: thumbnail yang membuka foto penuh di tab baru.
 * `full` dan `thumb` berupa URL penyaji storage, path lama, atau Base64 lama.
 */
export function ProductPhotoThumb({
  full,
  thumb,
  alt,
  className = "h-[120px] w-[120px] rounded-lg border border-slate-200",
  caption,
}: {
  full?: string;
  thumb?: string;
  alt: string;
  className?: string;
  /** Teks tautan di samping thumbnail. */
  caption?: ReactNode;
}) {
  if (!full) return <span className="text-slate-500">Tidak ada foto</span>;
  return (
    <a
      href={full}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Buka ${alt}`}
      onClick={(e) => openDataUrl(e, full)}
      className={cn(
        "inline-flex items-center gap-3",
        caption ? "text-xs font-medium text-blue-700 hover:underline" : undefined,
      )}
    >
      <PhotoThumb src={thumb || full} alt={alt} className={className} />
      {caption}
    </a>
  );
}
