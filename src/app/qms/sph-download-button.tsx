"use client";

import { Download, Loader2 } from "lucide-react";
import { useState } from "react";

import { useQms } from "./qms-context";
import { downloadSph } from "./leader/qms-sph-tab";

export function SphDownloadButton({ requestId }: { requestId: string }) {
  const { notify } = useQms();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await downloadSph(requestId);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal mengunduh SPH", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className="sph-download" disabled={busy} onClick={() => void download()}>
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
      {busy ? "Menyiapkan…" : "Download PDF SPH"}
    </button>
  );
}
