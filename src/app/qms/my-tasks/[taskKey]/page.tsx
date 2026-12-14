"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { useSupplierOptions } from "@/hooks/use-supplier-options";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import {
  buildAdminResponseBody,
  idr,
  pendingNote,
  PENDING_REASONS,
  remainingLabel,
  submitError,
  withCurrentOption,
  type ItemEdit,
} from "@/lib/qms-tasks";

import { useQms } from "../../qms-context";
import { EmptyRow, PageState, Panel, StatusPill } from "../../qms-ui";

const TABS = ["Overview", "Product Details", "Pricing & Response", "Task History"] as const;
type Tab = (typeof TABS)[number];
const ITEM_STATUSES = ["Todo", "Progress", "Hold", "Cancel", "Done"];

type HistoryRow = { _id?: string; action?: string; by?: string; at?: string };

export default function TaskDetailPage() {
  const params = useParams<{ taskKey: string }>();
  const key = decodeURIComponent(params.taskKey ?? "");
  const { tasks, nowMs, notify, act } = useQms();
  const task = useMemo(() => tasks.find((t) => t.key === key), [tasks, key]);

  const [tab, setTab] = useState<Tab>("Overview");
  const [edits, setEdits] = useState<Record<string, ItemEdit>>({});
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ reason: string; description: string } | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);

  const supplier = useSupplierOptions(tab === "Pricing & Response");
  const { loadVendors } = supplier;
  // Vendor untuk perusahaan yang sudah tersimpan harus tersedia saat tab dibuka.
  useEffect(() => {
    if (tab !== "Pricing & Response") return;
    for (const it of task?.items ?? []) if (it.perusahaanAdminItem) void loadVendors(it.perusahaanAdminItem);
  }, [tab, task, loadVendors]);
  const rid = task?.requestNumber;
  const base = rid ? `/api/e-procurement/requests/${encodeURIComponent(rid)}` : "";
  const dirty = Object.keys(edits).length > 0;
  const autoOpened = useRef<string | null>(null);

  // Task Masuk yang dibuka lewat tautan langsung ikut diklaim: langsung Drafting.
  const needsOpen = task?.status === "Masuk";
  useEffect(() => {
    if (!needsOpen || !base || autoOpened.current === base) return;
    autoOpened.current = base;
    void act(`${base}/open`, { method: "POST" }, "Task dibuka, status Drafting");
  }, [needsOpen, base, act]);

  useEffect(() => {
    if (tab !== "Task History" || !base) return;
    const c = new AbortController();
    fetch(`${base}/history`, { credentials: "include", cache: "no-store", signal: c.signal })
      .then((r) => r.json().catch(() => ({})))
      .then((j: { data?: HistoryRow[] }) => setHistory(j.data ?? []))
      .catch(() => setHistory([]));
    return () => c.abort();
  }, [tab, base, task?.updatedAt]);

  if (!task) {
    return (
      <PageState>
        <Panel title="Task tidak ditemukan">
          <EmptyRow text="Task tidak ada atau bukan bagian dari kategori Anda." />
          <div className="form-actions"><Link className="secondary-button" href="/qms/my-tasks">Kembali</Link></div>
        </Panel>
      </PageState>
    );
  }

  const value = <K extends keyof ItemEdit>(id: string, field: K, fallback: ItemEdit[K]) =>
    (edits[id]?.[field] ?? fallback ?? "") as string | number;
  const setField = (id: string, patch: ItemEdit) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));

  async function run(fn: () => Promise<boolean>, after?: () => void) {
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    if (ok) after?.();
  }

  const save = (patchAll?: ItemEdit, message = "Draft tersimpan", extra: Record<string, ItemEdit> = {}) => {
    const merged: Record<string, ItemEdit> = { ...edits };
    for (const it of task.items) {
      if (!it.id) continue;
      merged[it.id] = { ...merged[it.id], ...patchAll, ...extra[it.id] };
    }
    return act(`${base}/admin-response`, { method: "PUT", body: buildAdminResponseBody(task, merged) }, message);
  };

  const onSaveDraft = () =>
    run(async () => {
      const m: Record<string, ItemEdit> = {};
      for (const it of task.items) {
        if (!it.id) continue;
        const cur = edits[it.id]?.statusBarangAdmin ?? it.statusBarangAdmin;
        // Mulai mengisi = Progress; status yang dipilih admin tidak ditimpa.
        if (!cur || cur.toLowerCase() === "todo") m[it.id] = { statusBarangAdmin: "Progress" };
      }
      return save(undefined, "Draft tersimpan", m);
    }, () => setEdits({}));

  const onSubmit = () => {
    const err = submitError(task.items, edits);
    if (err) return notify(err);
    void run(
      () => save({ statusBarangAdmin: "Done" }, "Task disubmit untuk kompilasi"),
      () => setEdits({}),
    );
  };

  const onPending = () => {
    if (!pending?.reason) return notify("Pilih alasan hold");
    const note = pendingNote(pending.reason, pending.description);
    void run(async () => {
      const saved = await save({ catatanAdminItem: note }, "Alasan hold tersimpan");
      if (!saved) return false;
      return act(`${base}/status`, { method: "POST", body: { status: "Hold" } }, "Task di-hold");
    }, () => {
      setPending(null);
      setEdits({});
    });
  };

  const post = (status: string, msg: string) => run(() => act(`${base}/status`, { method: "POST", body: { status } }, msg));
  const open = task.status === "Masuk"; // sedang diklaim otomatis; form terkunci sebentar

  return (
    <PageState>
      <Panel
        kicker={`${task.customer} · ${task.categoryLabel}`}
        title={task.requestNumber}
        actions={<StatusPill status={task.status} />}
      >
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? " active" : ""}`} onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>

        {tab === "Overview" && (
          <div className="panel-body">
            <h3 className="form-section">Request Information</h3>
            <dl className="kv-grid">
              {[
                ["Request Number", task.requestNumber],
                ["Request Date", fmtDate(task.requestDate)],
                ["Requestor", task.requestor],
                ["Segmen", task.segmen],
                ["Customer / Pemohon", task.customer],
                ["KLPD", task.klpd],
                ["Lokasi", task.location],
                ["Deadline", fmtDate(task.deadline)],
                ["Sisa Waktu", remainingLabel(task.deadline, nowMs)],
                ["Product Category", task.categoryLabel],
                ["PIC", task.pic],
                ["Catatan Sales", task.notes || "-"],
              ].map(([k, v]) => <div className="kv" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </div>
        )}

        {tab === "Product Details" && (
          <div className="table-wrap" tabIndex={0}>
            <table>
              <thead><tr>{["No.", "Sub Kategori", "Brand", "Specification", "Qty", "Pagu per Item", "Status Barang"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {task.items.map((it, i) => (
                  <tr key={it.id ?? i}>
                    <td>{i + 1}</td>
                    <td>{it.subKategori || "-"}</td>
                    <td>{it.merek || "-"}</td>
                    <td style={{ whiteSpace: "normal", minWidth: 280 }}>{it.spesifikasi || "-"}</td>
                    <td>{it.qty ?? "-"}</td>
                    <td>{idr(it.paguPerItem)}</td>
                    <td>{it.statusBarangAdmin || "Todo"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "Pricing & Response" && (
          <div>
            {task.items.map((it, i) => {
              const id = it.id ?? String(i);
              const company = String(value(id, "perusahaanAdminItem", it.perusahaanAdminItem));
              const vendor = String(value(id, "vendorAdminItem", it.vendorAdminItem));
              return (
                <div className="item-card" key={id}>
                  <h3>{i + 1}. {it.subKategori || "Produk"} · {it.merek || "-"} · {it.qty} unit</h3>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor={`st-${id}`}>Status Barang</label>
                      <select id={`st-${id}`} disabled={open} value={String(value(id, "statusBarangAdmin", it.statusBarangAdmin || "Todo"))} onChange={(e) => setField(id, { statusBarangAdmin: e.target.value })}>
                        {ITEM_STATUSES.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor={`hg-${id}`}>Harga Tayang (Rp)</label>
                      <input id={`hg-${id}`} type="number" min={0} disabled={open} value={value(id, "hargaTayang", it.hargaTayang)} onChange={(e) => setField(id, { hargaTayang: e.target.value === "" ? "" : Number(e.target.value) })} />
                    </div>
                    <div className="field">
                      <label>Pagu per Item (Rp)</label>
                      <input readOnly value={idr(it.paguPerItem)} aria-label="Pagu per item" />
                    </div>
                    <div className="field">
                      <label htmlFor={`pt-${id}`}>Perusahaan</label>
                      <select
                        id={`pt-${id}`}
                        disabled={open}
                        value={company}
                        onChange={(e) => {
                          // Vendor milik perusahaan lama tidak berlaku lagi.
                          setField(id, { perusahaanAdminItem: e.target.value, vendorAdminItem: "" });
                          void supplier.loadVendors(e.target.value);
                        }}
                      >
                        <option value="">Pilih perusahaan</option>
                        {withCurrentOption(supplier.companies, company).map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor={`vd-${id}`}>Vendor / Supplier</label>
                      <select
                        id={`vd-${id}`}
                        disabled={open || !company}
                        value={vendor}
                        onChange={(e) => setField(id, { vendorAdminItem: e.target.value })}
                      >
                        <option value="">{company ? "Pilih vendor" : "Pilih perusahaan dahulu"}</option>
                        {withCurrentOption(supplier.vendors[company] ?? [], vendor).map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </div>
                    <div className="field span2">
                      <label htmlFor={`ct-${id}`}>Catatan</label>
                      <textarea id={`ct-${id}`} rows={2} disabled={open} value={value(id, "catatanAdminItem", it.catatanAdminItem)} onChange={(e) => setField(id, { catatanAdminItem: e.target.value })} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === "Task History" &&
          (history === null ? (
            <div className="loading">Memuat riwayat…</div>
          ) : history.length === 0 ? (
            <EmptyRow text="Belum ada riwayat." />
          ) : (
            history.map((h, i) => (
              <div className="list-row" key={h._id ?? i}>
                <span className="list-dot" />
                <div><strong>{h.action ?? "-"}</strong><p>{h.by ?? "-"}</p></div>
                <time>{fmtDateTime(h.at)}</time>
              </div>
            ))
          ))}

        {pending && (
          <div className="panel-body" style={{ borderTop: "1px solid var(--slate-100)" }}>
            <h3 className="form-section">Hold Task</h3>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="pr">Alasan Hold</label>
                <select id="pr" value={pending.reason} onChange={(e) => setPending({ ...pending, reason: e.target.value })}>
                  <option value="">Pilih alasan</option>
                  {PENDING_REASONS.map((r) => <option key={r}>{r}</option>)}
                </select>
              </div>
              <div className="field span2">
                <label htmlFor="pd">Keterangan</label>
                <textarea id="pd" rows={2} value={pending.description} onChange={(e) => setPending({ ...pending, description: e.target.value })} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button className="danger-button" type="button" disabled={busy} onClick={onPending}>Simpan Hold</button>
              <button className="secondary-button" type="button" onClick={() => setPending(null)}>Batal</button>
            </div>
          </div>
        )}

        <div className="form-actions">
          <Link className="secondary-button" href="/qms/my-tasks">Kembali</Link>
          {dirty && <span style={{ alignSelf: "center", fontSize: 11, color: "var(--slate-500)" }}>Ada perubahan belum disimpan</span>}
          {confirmCancel ? (
            <>
              <span style={{ alignSelf: "center", fontSize: 12 }}>Batalkan task ini?</span>
              <button className="danger-button" type="button" disabled={busy} onClick={() => void post("Cancel", "Task dibatalkan").then(() => setConfirmCancel(false))}>Ya, batalkan</button>
              <button className="secondary-button" type="button" onClick={() => setConfirmCancel(false)}>Tidak</button>
            </>
          ) : (
            task.status !== "Done" && task.status !== "Cancel" && (
              <button className="danger-button" type="button" disabled={busy} onClick={() => setConfirmCancel(true)}>Cancel Task</button>
            )
          )}
          {task.status === "Hold" && (
            <button className="secondary-button" type="button" disabled={busy} onClick={() => void post("Drafting", "Task dilanjutkan")}>Resume</button>
          )}
          {task.status === "Drafting" && (
            <>
              <button className="secondary-button" type="button" disabled={busy} onClick={() => setPending({ reason: "", description: "" })}>Hold Task</button>
              <button className="secondary-button" type="button" disabled={busy} onClick={onSaveDraft}>Save Draft</button>
              <button className="primary-button" type="button" disabled={busy} onClick={onSubmit}>Submit for Compilation</button>
            </>
          )}
        </div>
      </Panel>
    </PageState>
  );
}
