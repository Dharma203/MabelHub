"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";

import { useSupplierOptions } from "@/hooks/use-supplier-options";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import {
  buildAdminResponseBody,
  pendingNote,
  PENDING_REASONS,
  remainingLabel,
  doneError,
  submitError,
  type ItemEdit,
} from "@/lib/qms-tasks";

import { useQms } from "../../qms-context";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { Tabs } from "@/components/ui/tabs";
import { supplierKategoriFor } from "@/lib/supplier";
import { ProductDetailsTable } from "../../product-details-table";
import { VendorModal } from "../../vendor-modal";
import { useBrandPhotos } from "../../use-brand-photos";
import { ApprovalBadge, PageState, StatusPill } from "../../qms-ui";

const TABS = ["Overview", "Product Details", "Task History"] as const;
type Tab = (typeof TABS)[number];

type HistoryRow = { _id?: string; action?: string; by?: string; at?: string };

export default function TaskDetailPage() {
  const params = useParams<{ taskKey: string }>();
  const router = useRouter();
  const key = decodeURIComponent(params.taskKey ?? "");
  const { tasks, nowMs, notify, act } = useQms();
  const task = useMemo(
    // Tautan dari notifikasi/email hanya membawa nomor request: pakai task pertama request itu.
    () => tasks.find((t) => t.key === key) ?? tasks.find((t) => t.requestNumber === key),
    [tasks, key],
  );

  const [tab, setTab] = useState<Tab>("Overview");
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [vendorFor, setVendorFor] = useState<{ id: string; company: string; kategori: string } | null>(null);
  const [edits, setEdits] = useState<Record<string, ItemEdit>>({});
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ reason: string; description: string } | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);

  const supplier = useSupplierOptions(tab === "Product Details");
  const { loadVendors } = supplier;
  // Vendor untuk perusahaan yang sudah tersimpan harus tersedia saat tab dibuka.
  useEffect(() => {
    if (tab !== "Product Details") return;
    for (const it of task?.items ?? []) {
      if (it.perusahaanAdminItem) void loadVendors(it.perusahaanAdminItem);
    }
  }, [tab, task, loadVendors]);
  const rid = task?.requestNumber;
  const base = rid ? `/api/e-procurement/requests/${encodeURIComponent(rid)}` : "";
  const dirty = Object.keys(edits).length > 0;

  const { photos, adminPhotos, photoBusy, pick, pickAdmin, input: photoInput } = useBrandPhotos(base, tab === "Product Details", notify);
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
          <div className="form-actions"><Link className="secondary-button" href="/qms/new-task">Kembali</Link></div>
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

  const onSubmit = () => {
    const err = submitError(task.items, edits);
    if (err) return notify(err, "error");
    // Status barang tidak diubah di sini; pilihan user di tabel dipertahankan.
    void run(
      () => save(undefined, "Task disubmit"),
      () => {
        setEdits({});
        router.push("/qms/new-task");
      },
    );
  };

  const onPending = () => {
    if (!pending?.reason) return notify("Pilih alasan hold", "error");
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
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        {photoInput}
        {vendorFor && (
          <VendorModal
            companies={supplier.companies}
            company={vendorFor.company}
            kategori={vendorFor.kategori}
            onClose={() => setVendorFor(null)}
            onSaved={async ({ perusahaan, name }) => {
              await supplier.reloadVendors(perusahaan);
              setField(vendorFor.id, { perusahaanAdminItem: perusahaan, vendorAdminItem: name });
              setVendorFor(null);
              notify(`Vendor ${name} ditambahkan`);
            }}
          />
        )}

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
                ["Status Approval", <ApprovalBadge key="a" items={task.items} />],
                ["Catatan Sales", task.notes || "-"],
              ].map(([k, v]) => <div className="kv" key={String(k)}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </div>
        )}

        {tab === "Product Details" && (
          <ProductDetailsTable
            items={task.items}
            salesBendera={task.request.bendera}
            openItem={openItem}
            onToggle={(id) => setOpenItem(openItem === id ? null : id)}
            locked={open}
            busy={busy}
            value={(id, field, fallback) => value(id, field as keyof ItemEdit, fallback as ItemEdit[keyof ItemEdit])}
            setField={(id, patch) => setField(id, patch as ItemEdit)}
            getAlts={(id, it) => edits[id]?.vendorAlternatif ?? it.vendorAlternatif ?? []}
            setAlts={(id, alts) => setField(id, { vendorAlternatif: alts })}
            getProducts={(id, it) => edits[id]?.produkAlternatif ?? it.produkAlternatif ?? []}
            setProducts={(id, products) => setField(id, { produkAlternatif: products })}
            onSaveProducts={async (id, products) => {
              const ok = await act(
                `${base}/admin-response`,
                { method: "PUT", body: buildAdminResponseBody(task, { [id]: { produkAlternatif: products } }) },
                "Produk alternatif tersimpan",
              );
              // Draf produk alternatif sudah tersimpan; sisa edit barang tetap menunggu tombol Simpan.
              if (ok) {
                setEdits((e) => {
                  const { produkAlternatif: _saved, ...rest } = e[id] ?? {};
                  void _saved;
                  const next = { ...e };
                  if (Object.keys(rest).length) next[id] = rest;
                  else delete next[id];
                  return next;
                });
              }
              return ok;
            }}
            canEdit={(f) => f !== "paguPerItem" && f !== "feedbackLeader"}
            showApprovalStatus
            onStatus={(id, st) => {
              const it = task.items.find((x) => (x.id ?? "") === id);
              const err = st === "Done" && it ? doneError({ ...it, ...edits[id] }, true) : null;
              if (err) {
                setOpenItem(id);
                return notify(err, "error");
              }
              setField(id, { statusBarangAdmin: st });
            }}
            companies={supplier.companies}
            vendors={supplier.vendors}
            loadVendors={(c) => void supplier.loadVendors(c)}
            photos={photos}
            photoBusy={photoBusy}
            onPickPhoto={pick}
            adminPhotos={adminPhotos}
            onPickAdminPhoto={pickAdmin}
            onAddVendor={(id, company, itemCategory) => setVendorFor({ id, company, kategori: supplierKategoriFor(itemCategory) })}
          />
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
          <Link className="secondary-button" href="/qms/new-task">Kembali</Link>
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
          {(task.status === "Drafting" || task.status === "Proses") && (
            <>
              <button className="secondary-button" type="button" disabled={busy} onClick={() => setPending({ reason: "", description: "" })}>Hold Task</button>
              <button className="primary-button" type="button" disabled={busy} onClick={onSubmit}>Submit</button>
            </>
          )}
        </div>
      </Panel>
    </PageState>
  );
}
