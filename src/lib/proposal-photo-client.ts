import { preparePhoto, uploadPhoto } from "@/lib/eproc-photo-client";
import type { ProposalAttachment } from "@/lib/sales-proposal";

/** Kompres di browser lalu unggah ke storage; `url` berisi pratinjau lokal sampai usulan disimpan. */
export async function uploadProposalPhoto(file: File): Promise<ProposalAttachment> {
  const pending = await preparePhoto(file);
  URL.revokeObjectURL(pending.thumbUrl);
  const { fotoKey, thumbKey, token } = await uploadPhoto(pending);
  return { url: pending.fotoUrl, caption: "", fotoKey, thumbKey, token };
}
