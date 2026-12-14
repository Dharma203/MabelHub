"use client";

import { useParams } from "next/navigation";

import { LegacyEmbed } from "@/app/qms/qms-embed";
import { ProposalFormPage } from "@/components/sales-proposal/proposal-form";

export default function QmsUbahUsulanPage() {
  const { requestId } = useParams<{ requestId: string }>();
  return (
    <LegacyEmbed>
      <ProposalFormPage editId={decodeURIComponent(requestId)} listHref="/qms/sales/usulan" />
    </LegacyEmbed>
  );
}
