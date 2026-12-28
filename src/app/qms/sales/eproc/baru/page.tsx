"use client";

// Form request e-procurement dipakai apa adanya; hanya bingkainya yang QMS.
import { EProcurementRequestForm } from "@/components/e-procurement/request-form";
import { LegacyEmbed } from "@/components/ui/legacy-embed";

export default function QmsEProcBaruPage() {
  return (
    <LegacyEmbed>
      <EProcurementRequestForm embedded backHref="/qms/sales/eproc" />
    </LegacyEmbed>
  );
}
