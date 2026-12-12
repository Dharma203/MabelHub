"use client";

import { useParams } from "next/navigation";

import { ProposalFormPage } from "@/components/sales-proposal/proposal-form";

export default function UbahUsulanSalesPage() {
  const { requestId } = useParams<{ requestId: string }>();
  return <ProposalFormPage editId={decodeURIComponent(requestId)} />;
}
