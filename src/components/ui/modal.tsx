"use client";

import { useEffect, useId } from "react";

/** Dialog modal: tutup lewat Esc, klik latar, atau tombol ×. `busy` mengunci semuanya. */
export function Modal({
  title,
  kicker,
  onClose,
  busy,
  wide,
  children,
}: {
  title: string;
  kicker?: string;
  onClose: () => void;
  busy?: boolean;
  /** Untuk isi lebar (mis. keranjang berisi banyak kolom). */
  wide?: boolean;
  children: React.ReactNode;
}) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className={wide ? "modal wide" : "modal"} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-header">
          <div>
            {kicker && <p className="panel-kicker">{kicker}</p>}
            <h2 id={titleId}>{title}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Tutup" onClick={onClose} disabled={busy}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3 1.4 1.4Z" /></svg>
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
