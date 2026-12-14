"use client";

// Form request e-procurement dipakai apa adanya (1800+ baris); hanya bingkainya yang QMS.
import EProcurementRequestPage from "@/app/e-procurement/page";
import { LegacyEmbed } from "@/components/ui/legacy-embed";

export default function QmsEProcBaruPage() {
  return (
    <LegacyEmbed>
      <EProcurementRequestPage />
    </LegacyEmbed>
  );
}
