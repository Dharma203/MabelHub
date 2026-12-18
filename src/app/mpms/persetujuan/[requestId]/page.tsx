"use client";

import ApprovalDetailPage from "@/app/approval-eprocurement/[requestId]/page";
import { LegacyEmbed } from "@/components/ui/legacy-embed";

export default function MpmsApprovalDetailPage() {
  return (
    <LegacyEmbed>
      <ApprovalDetailPage />
    </LegacyEmbed>
  );
}
