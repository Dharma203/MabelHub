"use client";

import { LegacyEmbed } from "@/app/qms/qms-embed";
import { ProposalFormPage } from "@/components/sales-proposal/proposal-form";

export default function QmsTambahUsulanPage() {
  return (
    <LegacyEmbed>
      <ProposalFormPage listHref="/qms/sales/usulan" />
    </LegacyEmbed>
  );
}
