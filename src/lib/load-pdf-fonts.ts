import type { PdfFonts } from "@/lib/quotation-pdf";

async function loadFont(file: string): Promise<string> {
  const res = await fetch(`/fonts/carlito/${file}`);
  if (!res.ok) throw new Error("Gagal memuat font surat");
  const bytes = new Uint8Array(await res.arrayBuffer());
  let binary = "";
  // Dipotong per blok karena argumen fungsi punya batas panjang.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Memuat font Carlito untuk surat penawaran, di browser. */
export async function loadPdfFonts(): Promise<PdfFonts> {
  const [regular, bold, italic] = await Promise.all(
    ["Carlito-Regular.ttf", "Carlito-Bold.ttf", "Carlito-Italic.ttf"].map(loadFont),
  );
  return { regular, bold, italic };
}
