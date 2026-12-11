import { compressToBlob } from "@/lib/image-utils";

export type PendingPhoto = { foto: Blob; thumb: Blob; fotoUrl: string; thumbUrl: string };

/** Kompres di browser: foto penuh maks 1600px dan thumbnail maks 300px. */
export async function preparePhoto(file: File): Promise<PendingPhoto> {
  const foto = await compressToBlob(file, 1600, 0.8);
  const thumb = await compressToBlob(file, 300, 0.75);
  return {
    foto,
    thumb,
    fotoUrl: URL.createObjectURL(foto),
    thumbUrl: URL.createObjectURL(thumb),
  };
}

/** Unggah satu foto; hasilnya disertakan di body request E-Procurement. */
export async function uploadPhoto({ foto, thumb }: PendingPhoto) {
  const form = new FormData();
  form.append("foto", foto);
  form.append("thumb", thumb);
  const res = await fetch("/api/uploads/e-procurement", { method: "POST", body: form });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error ?? "Gagal mengunggah foto");
  return json.data as { fotoKey: string; thumbKey: string; token: string };
}
