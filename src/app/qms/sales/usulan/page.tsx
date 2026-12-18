"use client";

import Link from "next/link";

import { ProposalListPanel } from "../../qms-portal-ui";

export default function SalesUsulanPage() {
  return <ProposalListPanel actions={<Link className="primary-button" href="/qms/sales/usulan/tambah">+ SPH Mandiri baru</Link>} />;
}
