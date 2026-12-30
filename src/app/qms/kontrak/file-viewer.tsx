"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";

import { AsyncState } from "@/components/ui/async-state";
import { Modal } from "@/components/ui/modal";

export type ViewedFile = {
  title: string;
  kind: "pdf" | "image" | "other";
  /** Tombol Download di dalam pratinjau. */
  downloadable?: boolean;
  load: () => Promise<{ url: string; fileName: string }>;
};

type Loaded = Awaited<ReturnType<ViewedFile["load"]>>;

/** Pratinjau satu file di atas modal daftar, dengan tombol unduh. */
export function FileViewer({ file, onClose }: { file: ViewedFile; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [imageReady, setImageReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let url = "";
    file
      .load()
      .then((result) => {
        url = result.url;
        if (cancelled) URL.revokeObjectURL(url);
        else setLoaded(result);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Gagal memuat file");
      });
    return () => {
      cancelled = true;
      // Hanya berpengaruh untuk blob URL; URL biasa diabaikan browser.
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, attempt]);

  return (
    <Modal title={file.title} kicker="Pratinjau" onClose={onClose} wide>
      <AsyncState
        loading={!loaded && !error}
        error={error}
        loadingText="Menyiapkan file…"
        onRetry={() => {
          setError("");
          setLoaded(null);
          setImageReady(false);
          setAttempt((a) => a + 1);
        }}
      >
        {loaded && (
          <>
            {file.downloadable && (
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                <a className="sph-download" href={loaded.url} download={loaded.fileName}>
                  <Download className="size-4" aria-hidden />
                  Download
                </a>
              </div>
            )}
            {file.kind === "pdf" ? (
              <iframe src={`${loaded.url}#toolbar=0&view=FitH`} title={file.title} style={{ width: "100%", height: "62vh", border: "1px solid var(--slate-200)" }} />
            ) : file.kind === "image" ? (
              <>
                {!imageReady && <div className="loading" role="status">Menyiapkan file…</div>}
                {/* eslint-disable-next-line @next/next/no-img-element -- file privat, tidak lewat optimasi gambar */}
                <img
                  src={loaded.url}
                  alt={file.title}
                  onLoad={() => setImageReady(true)}
                  onError={() => setError("Gambar gagal dimuat")}
                  style={{ display: imageReady ? "block" : "none", maxWidth: "100%", maxHeight: "62vh", margin: "0 auto" }}
                />
              </>
            ) : (
              <p className="empty">Pratinjau tidak tersedia untuk Word dan Excel. Unduh lewat ikon download di daftar file.</p>
            )}
          </>
        )}
      </AsyncState>
    </Modal>
  );
}
