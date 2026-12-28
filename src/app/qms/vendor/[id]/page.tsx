"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { AsyncState } from "@/components/ui/async-state";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import { ToneBadge, type BadgeTone } from "@/components/ui/tone-badge";
import { useSupplierOptions } from "@/hooks/use-supplier-options";
import { fmtDateTime } from "@/lib/format-date";
import type { SupplierFields, SupplierUserRef } from "@/lib/supplier";
import { SUPPLIER_FIELD_LABELS, type SupplierHistoryAction } from "@/lib/supplier-history";

import { useQms } from "../../qms-context";
import { VendorModal } from "../../vendor-modal";

type Vendor = SupplierFields & { _id: string; updated_at: string; updated_by: SupplierUserRef; created_at: string; created_by: SupplierUserRef };
type Version = {
  version: number;
  action: SupplierHistoryAction;
  changed: (keyof SupplierFields)[];
  snapshot: SupplierFields;
  by: SupplierUserRef;
  at: string;
};

const TABS = ["Detail", "History"] as const;
const ACTION: Record<SupplierHistoryAction, { label: string; tone: BadgeTone }> = {
  create: { label: "Dibuat", tone: "completed" },
  update: { label: "Diubah", tone: "progress" },
  delete: { label: "Dihapus", tone: "cancelled" },
};
const FIELD_KEYS = Object.keys(SUPPLIER_FIELD_LABELS) as (keyof SupplierFields)[];

const show = (k: keyof SupplierFields, v: SupplierFields[keyof SupplierFields]) =>
  k === "is_top" ? (v ? "Ya" : "Tidak") : v === null || v === "" ? "-" : String(v);

function Fields({ data, changed = [] }: { data: SupplierFields; changed?: (keyof SupplierFields)[] }) {
  return (
    <dl className="kv-grid">
      {FIELD_KEYS.filter((k) => k !== "tahun_top" || data.is_top).map((k) => (
        <div className="kv" key={k}>
          <dt>{SUPPLIER_FIELD_LABELS[k]}{changed.includes(k) && <> <ToneBadge tone="todo">Berubah</ToneBadge></>}</dt>
          <dd>{show(k, data[k])}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function VendorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { notify } = useQms();
  const { companies } = useSupplierOptions();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Detail");
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [history, setHistory] = useState<Version[] | null>(null);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [editing, setEditing] = useState(false);
  const [viewing, setViewing] = useState<Version | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      setError("");
      try {
        const res = await fetch(`/api/supplier/${id}`, { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { data?: Vendor; error?: string };
        if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal memuat vendor");
        setVendor(json.data);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Gagal memuat vendor");
      }
    })();
    return () => controller.abort();
  }, [id, reloadKey]);

  useEffect(() => {
    if (tab !== "History") return;
    const controller = new AbortController();
    (async () => {
      setHistoryError("");
      try {
        const res = await fetch(`/api/supplier/${id}/history`, { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { data?: Version[]; error?: string };
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat riwayat");
        setHistory(json.data ?? []);
      } catch (err) {
        if (!controller.signal.aborted) setHistoryError(err instanceof Error ? err.message : "Gagal memuat riwayat");
      }
    })();
    return () => controller.abort();
  }, [id, tab, reloadKey]);

  return (
    <AsyncState loading={!vendor && !error} error={error} onRetry={reload}>
      {vendor && (
        <Panel
          kicker={vendor.perusahaan}
          title={vendor.name}
          actions={
            <div className="table-tools">
              <Link className="secondary-button" href="/qms/vendor">Kembali</Link>
              <button type="button" className="primary-button" onClick={() => setEditing(true)}>Edit</button>
            </div>
          }
        >
          <Tabs tabs={TABS} value={tab} onChange={setTab} />

          {tab === "Detail" && (
            <div className="panel-body">
              <Fields data={vendor} />
              <p className="section-note" style={{ marginTop: 16 }}>
                Dibuat {fmtDateTime(vendor.created_at)} oleh {vendor.created_by?.name ?? "-"} · Diperbarui {fmtDateTime(vendor.updated_at)} oleh {vendor.updated_by?.name ?? "-"}
              </p>
            </div>
          )}

          {tab === "History" && (
            <AsyncState loading={history === null && !historyError} error={historyError} onRetry={reload}>
              {history && history.length === 0 ? (
                <EmptyRow text="Belum ada riwayat perubahan." />
              ) : (
                <div className="table-wrap" tabIndex={0} aria-label="Riwayat perubahan vendor">
                  <table className="stack">
                    <thead><tr>{["Versi", "Aksi", "Perubahan", "Oleh", "Waktu"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                    <tbody>
                      {history?.map((v) => (
                        <tr key={v.version} className="clickable" tabIndex={0} onClick={() => setViewing(v)} onKeyDown={(e) => e.key === "Enter" && setViewing(v)}>
                          <td data-label="Versi" data-primary="">v{v.version}</td>
                          <td data-label="Aksi"><ToneBadge tone={ACTION[v.action].tone}>{ACTION[v.action].label}</ToneBadge></td>
                          <td data-label="Perubahan">{v.changed.length ? v.changed.map((k) => SUPPLIER_FIELD_LABELS[k]).join(", ") : "-"}</td>
                          <td data-label="Oleh">{v.by?.name ?? "-"}</td>
                          <td data-label="Waktu">{fmtDateTime(v.at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AsyncState>
          )}
        </Panel>
      )}

      {editing && vendor && (
        <VendorModal
          companies={companies}
          company={vendor.perusahaan}
          kategori={vendor.kategori ?? ""}
          vendor={vendor}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            notify("Vendor diperbarui");
            reload();
          }}
        />
      )}

      {viewing && (
        <Modal wide title={`Vendor versi v${viewing.version}`} kicker={`${ACTION[viewing.action].label} oleh ${viewing.by?.name ?? "-"} · ${fmtDateTime(viewing.at)}`} onClose={() => setViewing(null)}>
          <Fields data={viewing.snapshot} changed={viewing.changed} />
        </Modal>
      )}
    </AsyncState>
  );
}
