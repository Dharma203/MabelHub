export type ImageType = { contentType: "image/webp" | "image/jpeg"; extension: "webp" | "jpg" };

/**
 * Jenis gambar dari byte awal file, bukan dari nama atau header kiriman klien.
 * JPEG diterima karena sebagian browser (Safari/iOS) tidak bisa membuat WebP.
 */
export function detectImageType(bytes: Uint8Array): ImageType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length > 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    return { contentType: "image/webp", extension: "webp" };
  }
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  return null;
}

export type ScanType = { contentType: string; extension: "pdf" | "png" | "webp" | "jpg" };

/** File scan dokumen: PDF atau gambar, juga dikenali dari byte awalnya. */
export function detectScanType(bytes: Uint8Array): ScanType | null {
  const head = String.fromCharCode(...bytes.subarray(0, 5));
  if (head === "%PDF-") return { contentType: "application/pdf", extension: "pdf" };
  if (bytes.length > 8 && bytes[0] === 0x89 && head.slice(1, 4) === "PNG") return { contentType: "image/png", extension: "png" };
  return detectImageType(bytes);
}
