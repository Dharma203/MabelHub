"use client";

import { hasSuperView } from "@/lib/roles";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { PortalScope } from "@/components/layout/portal-scope";
import { useSession } from "@/components/session/SessionProvider";
import { AsyncState } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";
import { fmtDateTime } from "@/lib/format-date";
import { QUOTATION_COMPANIES } from "@/lib/quotation";
import { MAX_TTD_BYTES, ttdCompanyName } from "@/lib/ttd";
import { ROLE_LABELS, isRole } from "@/lib/roles";

type Row = {
  _id: string;
  userId: string;
  userName: string;
  userRole: string;
  perusahaan: string;
  imageUrl: string;
  updated_at: string;
  updated_by: string;
};
type UserOption = { _id: string; fullName?: string; username?: string; role?: string };
type Form = { userId: string; perusahaan: string; file: File | null };

const roleLabel = (role: string) => (isRole(role) ? ROLE_LABELS[role] : role || "-");
const EMPTY: Form = { userId: "", perusahaan: "", file: null };

/** Manajemen TTD: tanda tangan per user per perusahaan penerbit, dipakai di Preview dan Generate SPH. */
export default function ManajemenTtdPage() {
  const { user, loading: sessionLoading } = useSession();
  const authorized = hasSuperView(user?.role);

  const [rows, setRows] = useState<Row[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [viewing, setViewing] = useState<Row | null>(null);
  const [toast, setToast] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [res, usersRes] = await Promise.all([
        fetch("/api/ttd", { cache: "no-store", credentials: "include" }),
        fetch("/api/users", { cache: "no-store", credentials: "include" }),
      ]);
      const json = (await res.json().catch(() => ({}))) as { data?: Row[]; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Gagal memuat data TTD");
      const usersJson = (await usersRes.json().catch(() => ({}))) as { data?: UserOption[] };
      setRows(json.data ?? []);
      setUsers(usersRes.ok ? (usersJson.data ?? []) : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat data TTD");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authorized) void load();
  }, [authorized, load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((r) => [r.userName, ttdCompanyName(r.perusahaan), roleLabel(r.userRole)].some((v) => v.toLowerCase().includes(needle)));
  }, [rows, q]);

  if (sessionLoading) return <PortalScope><div className="loading">Memuat…</div></PortalScope>;
  if (!authorized) {
    return (
      <PortalScope>
        <div style={{ padding: 24 }}>
          <Panel title="Tidak punya akses"><div className="empty-state">Halaman ini hanya untuk Superadmin.</div></Panel>
        </div>
      </PortalScope>
    );
  }

  return (
    <PortalScope>
      <div style={{ padding: 24, display: "grid", gap: 16 }}>
        <Panel
          kicker="Manajemen"
          title={`Manajemen TTD (${rows.length})`}
          actions={
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <SearchBox bare value={q} onChange={setQ} label="Cari TTD" placeholder="Cari user atau perusahaan" />
              <button type="button" className="primary-button" onClick={() => setEditing("new")}>+ Tambah TTD</button>
            </div>
          }
        >
          <AsyncState loading={loading} error={error} onRetry={() => void load()}>
            <DataTable
              rows={filtered}
              rowKey={(r) => r._id}
              empty={q ? "Tidak ada TTD yang cocok." : "Belum ada TTD. Surat penawaran dicetak tanpa tanda tangan sampai ada datanya."}
              head={["User", "Perusahaan", "TTD", "Diubah", "Aksi"]}
              row={(r) => [
                <div key="u"><strong>{r.userName}</strong><br /><small>{roleLabel(r.userRole)}</small></div>,
                ttdCompanyName(r.perusahaan),
                // eslint-disable-next-line @next/next/no-img-element -- gambar dari penyaji aplikasi, ukuran tidak diketahui
                <button key="img" type="button" className="link-button" title="Lihat TTD" aria-label={`Lihat TTD ${r.userName}`} onClick={() => setViewing(r)}>
                  <img src={r.imageUrl} alt={`TTD ${r.userName}`} style={{ height: 40, maxWidth: 110, objectFit: "contain", background: "#fff", border: "1px solid var(--slate-200)", borderRadius: 6 }} />
                </button>,
                <div key="d">{fmtDateTime(r.updated_at)}<br /><small>{r.updated_by}</small></div>,
                <div key="a" style={{ display: "flex", gap: 12 }}>
                  <button type="button" className="link-button" onClick={() => setEditing(r)}>Ubah</button>
                  <button type="button" className="link-button" style={{ color: "var(--red)" }} onClick={() => setDeleting(r)}>Hapus</button>
                </div>,
              ]}
            />
          </AsyncState>
        </Panel>
      </div>

      {editing && (
        <TtdFormModal
          row={editing === "new" ? null : editing}
          users={users}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setToast(message);
            void load();
          }}
        />
      )}
      {deleting && (
        <DeleteModal
          row={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            setToast("TTD dihapus");
            void load();
          }}
        />
      )}
      {viewing && (
        <Modal title={`TTD ${viewing.userName}`} kicker={ttdCompanyName(viewing.perusahaan)} onClose={() => setViewing(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={viewing.imageUrl} alt={`TTD ${viewing.userName}`} style={{ width: "100%", maxHeight: 360, objectFit: "contain", background: "#fff" }} />
        </Modal>
      )}
      <div className={`toast success${toast ? " show" : ""}`} role="status">{toast}</div>
    </PortalScope>
  );
}

function TtdFormModal({
  row,
  users,
  onClose,
  onSaved,
}: {
  row: Row | null;
  users: UserOption[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState<Form>(row ? { userId: row.userId, perusahaan: row.perusahaan, file: null } : EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (form.file ? URL.createObjectURL(form.file) : row?.imageUrl ?? ""), [form.file, row]);
  useEffect(() => () => {
    if (form.file) URL.revokeObjectURL(preview);
  }, [form.file, preview]);

  const userOptions = useMemo(
    () => [...users].sort((a, b) => (a.fullName || a.username || "").localeCompare(b.fullName || b.username || "")),
    [users],
  );

  function pick(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return setError("File TTD harus berupa gambar PNG, JPG, atau WebP");
    if (file.size > MAX_TTD_BYTES) return setError("Ukuran file TTD maksimal 2 MB");
    setError("");
    setForm((f) => ({ ...f, file }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.userId) return setError("User wajib dipilih");
    if (!form.perusahaan) return setError("Perusahaan wajib dipilih");
    if (!row && !form.file) return setError("File TTD wajib diunggah");
    setSaving(true);
    setError("");
    try {
      const body = new FormData();
      body.append("userId", form.userId);
      body.append("perusahaan", form.perusahaan);
      if (form.file) body.append("file", form.file);
      const res = await fetch(row ? `/api/ttd/${row._id}` : "/api/ttd", { method: row ? "PUT" : "POST", credentials: "include", body });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Gagal menyimpan TTD");
      onSaved(row ? "TTD diperbarui" : "TTD ditambahkan");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan TTD");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={row ? "Ubah TTD" : "Tambah TTD"} kicker="Manajemen TTD" onClose={onClose} busy={saving}>
      <form onSubmit={submit} noValidate style={{ display: "grid", gap: 14 }}>
        {error && <div className="error-box" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="ttd-user">User *</label>
          <select id="ttd-user" value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
            <option value="">Pilih user</option>
            {userOptions.map((u) => (
              <option key={u._id} value={u._id}>{`${u.fullName || u.username} (${roleLabel(u.role ?? "")})`}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ttd-perusahaan">Perusahaan *</label>
          <select id="ttd-perusahaan" value={form.perusahaan} onChange={(e) => setForm({ ...form, perusahaan: e.target.value })}>
            <option value="">Pilih perusahaan</option>
            {QUOTATION_COMPANIES.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ttd-file">TTD {row ? "" : "*"}</label>
          <input
            ref={fileRef}
            id="ttd-file"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <p className="field-hint">PNG, JPG, atau WebP, maksimal 2 MB. {row ? "Kosongkan untuk tetap memakai gambar saat ini." : "PNG berlatar transparan paling bagus."}</p>
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Pratinjau TTD" style={{ height: 120, maxWidth: "100%", objectFit: "contain", background: "#fff", border: "1px solid var(--slate-200)", borderRadius: 8, padding: 8 }} />
          )}
        </div>
        <div className="form-actions" style={{ padding: "4px 0 0" }}>
          <button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Batal</button>
          <button type="submit" className="primary-button" disabled={saving}>{saving ? "Menyimpan…" : "Simpan"}</button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteModal({ row, onClose, onDeleted }: { row: Row; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/ttd/${row._id}`, { method: "DELETE", credentials: "include" });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Gagal menghapus TTD");
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menghapus TTD");
      setBusy(false);
    }
  }

  return (
    <Modal title="Hapus TTD?" kicker="Manajemen TTD" onClose={onClose} busy={busy}>
      <p style={{ margin: "0 0 14px" }}>
        TTD <strong>{row.userName}</strong> untuk <strong>{ttdCompanyName(row.perusahaan)}</strong> akan dihapus permanen. Surat penawaran berikutnya dicetak tanpa tanda tangan.
      </p>
      {error && <div className="error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}
      <div className="form-actions" style={{ padding: 0 }}>
        <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Batal</button>
        <button type="button" className="danger-button" disabled={busy} onClick={() => void remove()}>{busy ? "Menghapus…" : "Hapus"}</button>
      </div>
    </Modal>
  );
}
