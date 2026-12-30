"use client";

import Link from "next/link";

import { useSession } from "@/components/session/SessionProvider";
import { normalizeStatus } from "@/lib/e-procurement-status";
import { isLeaderSalesPortal } from "@/lib/roles";

import { RequestListPanel } from "../../qms-portal-ui";

export default function SalesEprocPage() {
  const { user } = useSession();
  // Leader Sales / Admin Sales: baris membuka detail (lihat saja), tombol Edit membuka form revisi.
  const leaderSales = isLeaderSalesPortal(user?.role);
  return (
    <RequestListPanel
      tipe="request"
      kicker="Pengajuan"
      title="Form Quotation"
      detailBase="/qms/sales/eproc"
      approvalStatusColumn={leaderSales}
      sphDownload
      flow
      viewHref={leaderSales ? (r) => `/qms/sales/eproc/${encodeURIComponent(r.requestId)}/detail` : undefined}
      editHref={
        leaderSales
          ? (r) => (normalizeStatus(r.statusUsulan) === "Masuk" ? `/qms/sales/eproc/${encodeURIComponent(r.requestId)}?edit=1` : null)
          : undefined
      }
      empty="Belum ada form quotation."
      expandable={!leaderSales}
      actions={<Link className="primary-button" href="/qms/sales/eproc/baru">+ Request baru</Link>}
    />
  );
}
