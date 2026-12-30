"use client";

import { useEffect, useState } from "react";

import { AsyncState } from "@/components/ui/async-state";
import { FlowChart } from "@/components/ui/flow-chart";
import { Modal } from "@/components/ui/modal";
import { fmtDateTime } from "@/lib/format-date";
import { requestFlow, type FlowPics, type FlowRow, type FlowState } from "@/lib/request-flow";

const STATE_LABEL: Record<FlowState, string> = {
  done: "Selesai",
  active: "Berjalan",
  hold: "Tertahan",
  stopped: "Dibatalkan",
  todo: "Menunggu",
};

export function RequestFlowModal({ row, onClose }: { row: FlowRow & { requestId: string }; onClose: () => void }) {
  const [pics, setPics] = useState<FlowPics | null>(null);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/e-procurement/requests/${encodeURIComponent(row.requestId)}/flow-pics`, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as { data?: FlowPics; error?: string };
        if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal memuat nama PIC");
        setPics(json.data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Gagal memuat nama PIC");
      });
    return () => controller.abort();
  }, [row.requestId, nonce]);

  const retry = () => {
    setError("");
    setNonce((n) => n + 1);
  };

  const steps = pics
    ? requestFlow(row, pics).map((s) => ({
        ...s,
        stateLabel: STATE_LABEL[s.state],
        pic: `PIC: ${s.pic || "Tidak diketahui"}`,
        details: s.date ? [...s.details, fmtDateTime(s.date)] : s.details,
      }))
    : [];

  return (
    <Modal kicker="Alur pengerjaan" title={row.requestId} onClose={onClose} wide>
      <AsyncState loading={!pics && !error} error={error} onRetry={retry}>
        <FlowChart steps={steps} />
      </AsyncState>
    </Modal>
  );
}
