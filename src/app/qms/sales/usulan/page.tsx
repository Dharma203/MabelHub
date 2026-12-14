"use client";

import Link from "next/link";

import { ProposalListPanel } from "../../qms-portal-ui";

export default function SalesUsulanPage() {
  return <ProposalListPanel actions={<Link className="text-button" href="/qms/sales/usulan/tambah">+ Usulan baru</Link>} />;
}
