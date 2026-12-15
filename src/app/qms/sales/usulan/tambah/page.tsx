"use client";

import { LegacyEmbed } from "@/components/ui/legacy-embed";
import { ProposalFormPage } from "@/components/sales-proposal/proposal-form";

export default function QmsTambahUsulanPage() {
  return (
    <LegacyEmbed>
      <ProposalFormPage qms listHref="/qms/sales/usulan" />
    </LegacyEmbed>
  );
}
