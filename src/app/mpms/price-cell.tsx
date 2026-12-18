"use client";

import { useState } from "react";

import { formatRupiah } from "@/lib/format-rupiah";

/** Nominal yang diisi langsung di sel tabel: klik untuk isi, Edit untuk mengoreksi. */
export function PriceCell({
  label,
  value,
  initial = value,
  reasonRequired = value !== null,
  disabled,
  validate = (n) => (n > 0 ? "" : "Harus lebih dari 0"),
  onSave,
}: {
  label: string;
  value: number | null;
  /** Isi awal kotak input bila berbeda dari nilai yang tampil. */
  initial?: number | null;
  reasonRequired?: boolean;
  disabled: boolean;
  validate?: (n: number) => string;
  onSave: (value: number, reason: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const start = () => {
    setDraft(initial === null ? "" : String(initial));
    setReason("");
    setError("");
  };

  if (draft === null) {
    return value === null ? (
      <button type="button" className="secondary-button" disabled={disabled} aria-label={`Isi ${label}`} onClick={start}>
        Klik untuk isi
      </button>
    ) : (
      <span className="price-cell-view">
        <button type="button" className="price-value" disabled={disabled} title={`Edit ${label}`} onClick={start}>
          {formatRupiah(value)}
        </button>
        <button type="button" className="link-button" disabled={disabled} aria-label={`Edit ${label}`} onClick={start}>
          Edit
        </button>
      </span>
    );
  }

  async function save() {
    const n = Number(draft);
    const problem = !draft?.trim() || !Number.isFinite(n)
      ? "Isi nominal dahulu"
      : validate(n) || (reasonRequired && !reason.trim() ? "Alasan perubahan wajib diisi" : "");
    setError(problem);
    if (problem) return;
    if (await onSave(n, reason.trim())) setDraft(null);
    else setError("Gagal menyimpan, coba lagi");
  }

  return (
    <form
      className="price-cell-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={(e) => e.key === "Escape" && setDraft(null)}
    >
      <input type="number" autoFocus aria-label={label} placeholder="Nominal" value={draft} disabled={disabled} onChange={(e) => setDraft(e.target.value)} />
      {Number(draft) !== 0 && Number.isFinite(Number(draft)) && <span className="cell-note">{formatRupiah(Number(draft))}</span>}
      {reasonRequired && (
        <input type="text" aria-label={`Alasan perubahan ${label}`} placeholder="Alasan perubahan" value={reason} disabled={disabled} onChange={(e) => setReason(e.target.value)} />
      )}
      {error && <span className="price-cell-error" role="alert">{error}</span>}
      <span className="row-actions">
        <button type="submit" className="primary-button" disabled={disabled}>Simpan</button>
        <button type="button" className="secondary-button" disabled={disabled} onClick={() => setDraft(null)}>Batal</button>
      </span>
    </form>
  );
}
