"use client";

import { useState } from "react";
import { ImageOff, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

/** Penanda foto sedang dimuat (spinner + teks) atau gagal dimuat; dipakai thumbnail dan popup. */
export function PhotoState({ failed, className }: { failed?: boolean; className?: string }) {
  return (
    <span
      role={failed ? "alert" : "status"}
      className={cn("flex flex-col items-center justify-center gap-1 p-1 text-center text-[10px] leading-tight text-slate-500", className)}
    >
      {failed ? <ImageOff className="size-4" aria-hidden /> : <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
      {failed ? "Gagal memuat gambar" : "Memuat Gambar"}
    </span>
  );
}

/** Thumbnail yang dimuat saat terlihat; menampilkan "Memuat Gambar" selama dimuat dan keterangan bila gagal. */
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
  const [loadedSrc, setLoadedSrc] = useState("");
  const [failedSrc, setFailedSrc] = useState("");
  const failed = failedSrc === src;
  const loaded = loadedSrc === src;

  return (
    <span className={cn("relative block overflow-hidden bg-slate-100", className)}>
      {!failed && (
        // eslint-disable-next-line @next/next/no-img-element -- signed URL berubah-ubah, tidak cocok untuk next/image
        <img
          // Foto dari cache bisa sudah selesai sebelum onLoad terpasang.
          ref={(el) => {
            if (el?.complete && el.naturalWidth > 0) setLoadedSrc(src);
          }}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
          className={cn("size-full object-cover transition-opacity", loaded ? "opacity-100" : "opacity-0")}
        />
      )}
      {!loaded && <PhotoState failed={failed} className="absolute inset-0" />}
    </span>
  );
}
