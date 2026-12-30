"use client";

import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { BsDownload } from "react-icons/bs";

import { useQms } from "./qms-context";
import { downloadSph } from "./leader/qms-sph-tab";

export function SphDownloadButton({
  requestId,
  iconOnly,
  onDownload = () => downloadSph(requestId),
}: {
  requestId: string;
  iconOnly?: boolean;
  /** Sumber PDF lain (mis. SPH Mandiri); bawaannya SPH dari request. */
  onDownload?: () => Promise<void>;
}) {
  const { notify } = useQms();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await onDownload();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal mengunduh SPH", "error");
    } finally {
      setBusy(false);
    }
  };
  if (iconOnly) {
    return (
      <button type="button" className="icon-button act-download" disabled={busy} onClick={() => void download()} aria-label={`Download SPH ${requestId}`} title={busy ? "Menyiapkan…" : "Download SPH"}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <BsDownload className="size-4" aria-hidden />}
      </button>
    );
  }
  return (
    <button type="button" className="sph-download" disabled={busy} onClick={() => void download()}>
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
      {busy ? "Menyiapkan…" : "Download"}
    </button>
  );
}
