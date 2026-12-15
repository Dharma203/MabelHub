"use client";

import Link from "next/link";

import { RequestListPanel } from "../../qms-portal-ui";

export default function SalesEprocPage() {
  return (
    <RequestListPanel
      tipe="request"
      kicker="Pengajuan"
      title="Request E-Procurement"
      detailBase="/qms/sales/eproc"
      empty="Belum ada request e-procurement."
      actions={<Link className="primary-button" href="/qms/sales/eproc/baru">+ Request baru</Link>}
    />
  );
}
