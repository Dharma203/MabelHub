"use client";

import { useParams } from "next/navigation";

import { LegacyEmbed } from "@/components/ui/legacy-embed";
import { ProposalFormPage } from "@/components/sales-proposal/proposal-form";

export default function QmsUbahUsulanPage() {
  const { requestId } = useParams<{ requestId: string }>();
  return (
    <LegacyEmbed>
      <ProposalFormPage qms editId={decodeURIComponent(requestId)} listHref="/qms/sales/usulan" />
    </LegacyEmbed>
  );
}
