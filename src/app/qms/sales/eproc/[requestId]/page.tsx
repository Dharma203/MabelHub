"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { EProcurementRequestForm } from "@/components/e-procurement/request-form";
import { LegacyEmbed } from "@/components/ui/legacy-embed";

import { SphDownloadButton } from "../../../sph-download-button";

/** Detail request = form create yang terkunci; Ubah Data membuka revisi. Dipakai Sales dan Leader. */
export default function RequestDetailPage() {
  const params = useParams<{ requestId: string }>();
  const rid = decodeURIComponent(params.requestId ?? "");
  const [version, setVersion] = useState(0);
  const router = useRouter();
  // Ikon edit di daftar membuka halaman ini langsung dalam mode revisi (?ubah=1; Leader Sales memakai ?edit=1).
  const searchParams = useSearchParams();
  const startEditing = searchParams.get("ubah") === "1" || searchParams.get("edit") === "1";

  return (
    <>
      <div className="form-actions" style={{ justifyContent: "flex-start", border: 0 }}>
        <Link className="secondary-button" href="/qms/sales/eproc">Kembali</Link>
      </div>
      <LegacyEmbed>
        <EProcurementRequestForm embedded key={`${rid}-${version}`} detailId={rid}
          startEditing={startEditing}
          renderActions={(statusAkhir) => (
            <>
              <div style={{ textAlign: "right" }}>
                <p className="figure-label" style={{ margin: 0 }}>Status Akhir</p>
                <strong>{statusAkhir || "Belum ditentukan"}</strong>
              </div>
              {statusAkhir === "RILIS SPH" && <SphDownloadButton requestId={rid} />}
            </>
          )}
          onSaved={() => {
            router.replace(`/qms/sales/eproc/${encodeURIComponent(rid)}`);
            setVersion((v) => v + 1);
          }}
        />
      </LegacyEmbed>
    </>
  );
}
