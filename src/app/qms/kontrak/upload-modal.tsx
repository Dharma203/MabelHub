"use client";

import { useRef, useState } from "react";

import { Modal } from "@/components/ui/modal";
import { DOC_ACCEPT, MAX_DOC_BYTES } from "@/lib/kontrak";

import { useQms } from "../qms-context";

const fileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 2 })} MB`;

const tooBig = (file: File) => file.size > MAX_DOC_BYTES;

/** Pilih file, lihat nama dan ukurannya, lalu unggah yang lolos batas ukuran. */
export function UploadModal({
  contractId,
  code,
  onUploaded,
  onClose,
}: {
  contractId: string;
  code: string;
  onUploaded: () => Promise<void>;
  onClose: () => void;
}) {
  const { notify } = useQms();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const valid = files.filter((f) => !tooBig(f));

  async function upload() {
    setBusy(true);
    const failed: File[] = [];
    const reasons: string[] = [];
    // Berurutan: satu file per request.
    for (const file of valid) {
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch(`/api/qms/kontrak/${contractId}/dokumentasi`, { method: "POST", body: form });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(json.error ?? "gagal diunggah");
      } catch (e) {
        failed.push(file);
        reasons.push(`${file.name}: ${e instanceof Error ? e.message : "gagal diunggah"}`);
      }
    }
    await onUploaded();
    setBusy(false);
    if (failed.length) {
      // File yang gagal tetap di daftar supaya bisa dicoba lagi.
      setFiles(failed);
      notify(reasons.join("; "), "error");
    } else {
      notify(`${valid.length} file diunggah`);
      onClose();
    }
  }

  return (
    <Modal title="Upload Dokumentasi" kicker={code} onClose={onClose} busy={busy}>
      <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--slate-700)" }}>
        Gambar, PDF, Word, atau Excel. Maksimal 2 MB per file.
      </p>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => input.current?.click()}>
        {files.length ? "Ganti file" : "Pilih file"}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={DOC_ACCEPT}
        onChange={(e) => {
          const picked = [...(e.target.files ?? [])];
          e.target.value = "";
          if (picked.length) setFiles(picked);
        }}
      />

      {files.length > 0 && (
        <ul aria-live="polite" style={{ listStyle: "none", margin: "14px 0 0", padding: 0, fontSize: 13 }}>
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} style={{ padding: "8px 0", borderTop: "1px solid var(--slate-100)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span style={{ minWidth: 0, wordBreak: "break-word" }}>{f.name}</span>
                <span style={{ flex: "none", fontVariantNumeric: "tabular-nums", color: "var(--slate-700)" }}>{fileSize(f.size)}</span>
              </div>
              {tooBig(f) && <p className="field-error">Tidak bisa diupload karena melebihi batas ukuran 2 MB.</p>}
            </li>
          ))}
        </ul>
      )}

      <div className="form-actions" style={{ padding: "16px 0 0", marginTop: 14 }}>
        <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Batal</button>
        <button type="button" className="primary-button" disabled={busy || valid.length === 0} onClick={() => void upload()}>
          {busy ? "Mengunggah…" : valid.length ? `Upload ${valid.length} file` : "Upload"}
        </button>
      </div>
    </Modal>
  );
}
