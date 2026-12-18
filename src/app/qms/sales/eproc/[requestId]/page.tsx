"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";

import { EProcurementRequestForm } from "@/components/e-procurement/request-form";
import { LegacyEmbed } from "@/components/ui/legacy-embed";

/** Detail request = form create yang terkunci; Ubah Data membuka revisi. Dipakai Sales dan Leader. */
export default function RequestDetailPage() {
  const params = useParams<{ requestId: string }>();
  const rid = decodeURIComponent(params.requestId ?? "");
  const [version, setVersion] = useState(0);
  const startEditing = useSearchParams().get("edit") === "1";

  return (
    <>
      <div className="form-actions" style={{ justifyContent: "flex-start", border: 0 }}>
        <Link className="secondary-button" href="/qms/sales/eproc">Kembali</Link>
      </div>
      <LegacyEmbed>
        <EProcurementRequestForm embedded key={`${rid}-${version}`} detailId={rid} startEditing={startEditing} onSaved={() => setVersion((v) => v + 1)} />
      </LegacyEmbed>
    </>
  );
}
