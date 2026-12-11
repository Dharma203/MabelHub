"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

/** Thumbnail yang dimuat saat terlihat; menampilkan keterangan bila foto gagal dimuat. */
export function PhotoThumb({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  // Disimpan per src, supaya foto pengganti dicoba dimuat lagi.
  const [failedSrc, setFailedSrc] = useState("");

  if (failedSrc === src) {
    return (
      <span
        className={cn(
          "flex items-center justify-center bg-slate-100 p-1 text-center text-[9px] leading-tight text-slate-500",
          className,
        )}
      >
        Foto tidak dapat dimuat
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- signed URL berubah-ubah, tidak cocok untuk next/image
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
      className={cn("object-cover", className)}
    />
  );
}
