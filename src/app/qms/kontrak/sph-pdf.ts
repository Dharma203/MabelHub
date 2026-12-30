import { buildPdf } from "@/components/sales-proposal/proposal-preview";
import type { KontrakRow } from "@/lib/kontrak";
import type { SalesProposal } from "@/lib/sales-proposal";

import { sphLetter } from "../leader/qms-sph-tab";

/** PDF satu SPH pada kontrak: SPH Mandiri dari usulannya, selainnya dari request. */
export async function sphPdf({ number, company, requestId }: KontrakRow["sph"][number]) {
  if (!company) throw new Error(`Data SPH ${number} tidak ditemukan`);
  if (!company.startsWith("sales:")) return sphLetter(requestId, company);

  const res = await fetch(`/api/e-procurement/proposals/${encodeURIComponent(requestId)}`, { cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as { data?: { proposal: SalesProposal | null }; error?: string };
  if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal memuat SPH");
  const { proposal } = json.data;
  // Usulan yang sudah pindah bendera tidak boleh tampil sebagai SPH lama.
  if (!proposal || `sales:${proposal.perusahaan}` !== company) throw new Error(`SPH ${number} sudah diganti atau dihapus`);
  return buildPdf(requestId, proposal);
}
