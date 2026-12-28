"use client";

import { useState } from "react";

import { Modal } from "@/components/ui/modal";
import { SUPPLIER_KATEGORI, SUPPLIER_SUMBER, type SupplierFields } from "@/lib/supplier";

type Form = {
  perusahaan: string;
  kategori: string;
  name: string;
  tahun: string;
  sumber: string;
  link_sumber: string;
  pic_name: string;
  no_telepon: string;
  alamat: string;
  is_top: "Ya" | "Tidak";
  tahun_top: string;
};

/** Tambah vendor (atau ubah, bila `vendor` diberikan); isian sama dengan menu Vendor di MabelHub. */
export function VendorModal({
  companies,
  company,
  kategori,
  vendor,
  onClose,
  onSaved,
}: {
  companies: string[];
  /** Perusahaan awal (milik barang yang sedang dibuka). */
  company: string;
  kategori: string;
  /** Vendor yang diubah; kosong = vendor baru. */
  vendor?: SupplierFields & { _id: string };
  onClose: () => void;
  onSaved: (vendor: { perusahaan: string; name: string }) => void;
}) {
  const [form, setForm] = useState<Form>(
    vendor
      ? {
          perusahaan: vendor.perusahaan,
          kategori: vendor.kategori ?? "",
          name: vendor.name,
          tahun: vendor.tahun,
          sumber: vendor.sumber ?? "",
          link_sumber: vendor.link_sumber ?? "",
          pic_name: vendor.pic_name ?? "",
          no_telepon: vendor.no_telepon ?? "",
          alamat: vendor.alamat ?? "",
          is_top: vendor.is_top ? "Ya" : "Tidak",
          tahun_top: vendor.tahun_top ?? "",
        }
      : {
          perusahaan: company,
          kategori,
          name: "",
          tahun: String(new Date().getFullYear()),
          sumber: "",
          link_sumber: "",
          pic_name: "",
          no_telepon: "",
          alamat: "",
          is_top: "Tidak",
          tahun_top: "",
        },
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const options = companies.includes(form.perusahaan) || !form.perusahaan ? companies : [form.perusahaan, ...companies];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.perusahaan || !form.name.trim() || !form.tahun.trim()) return setError("Perusahaan, Vendor, dan Tahun wajib diisi");
    setSaving(true);
    setError("");
    try {
      const res = await fetch(vendor ? `/api/supplier/${vendor._id}` : "/api/supplier", {
        method: vendor ? "PUT" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, is_top: form.is_top === "Ya", kategori: form.kategori || null }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Gagal menyimpan vendor");
      onSaved({ perusahaan: form.perusahaan, name: form.name.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan vendor");
    } finally {
      setSaving(false);
    }
  }

  const grid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 };
  const wide: React.CSSProperties = { gridColumn: "1 / -1" };

  return (
    <Modal title={vendor ? "Edit Vendor" : "Tambah Vendor"} kicker="Vendor / Supplier" onClose={onClose} busy={saving}>
      <form onSubmit={submit} noValidate>
        {error && <div className="error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}
        <div style={grid}>
          <div className="field" style={wide}>
            <label htmlFor="vm-perusahaan">Perusahaan *</label>
            <select id="vm-perusahaan" value={form.perusahaan} onChange={(e) => set({ perusahaan: e.target.value })}>
              <option value="">Pilih perusahaan</option>
              {options.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="field" style={wide}>
            <label htmlFor="vm-name">Vendor *</label>
            <input id="vm-name" value={form.name} placeholder="Nama vendor / supplier" onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="vm-kategori">Kategori</label>
            <select id="vm-kategori" value={form.kategori} onChange={(e) => set({ kategori: e.target.value })}>
              <option value="">Pilih kategori</option>
              {SUPPLIER_KATEGORI.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="vm-tahun">Tahun *</label>
            <input id="vm-tahun" inputMode="numeric" value={form.tahun} placeholder="2025" onChange={(e) => set({ tahun: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="vm-sumber">Sumber Vendor</label>
            <select id="vm-sumber" value={form.sumber} onChange={(e) => set({ sumber: e.target.value })}>
              <option value="">Pilih sumber</option>
              {(form.sumber && !(SUPPLIER_SUMBER as readonly string[]).includes(form.sumber) ? [form.sumber] : []).map((s) => <option key={s} value={s}>{s}</option>)}
              {SUPPLIER_SUMBER.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="vm-link-sumber">Link Sumber</label>
            <input id="vm-link-sumber" type="url" value={form.link_sumber} placeholder="https://..." onChange={(e) => set({ link_sumber: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="vm-pic">PIC</label>
            <input id="vm-pic" value={form.pic_name} placeholder="Nama PIC" onChange={(e) => set({ pic_name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="vm-telp">No Telepon</label>
            <input id="vm-telp" type="tel" value={form.no_telepon} placeholder="08xx" onChange={(e) => set({ no_telepon: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="vm-top">Sudah TOP?</label>
            <select id="vm-top" value={form.is_top} onChange={(e) => set({ is_top: e.target.value as Form["is_top"] })}>
              <option>Tidak</option>
              <option>Ya</option>
            </select>
          </div>
          {form.is_top === "Ya" && (
            <div className="field">
              <label htmlFor="vm-tahun-top">Tahun TOP</label>
              <input id="vm-tahun-top" inputMode="numeric" maxLength={4} value={form.tahun_top} placeholder="2024" onChange={(e) => set({ tahun_top: e.target.value.replace(/\D/g, "") })} />
            </div>
          )}
          <div className="field" style={wide}>
            <label htmlFor="vm-alamat">Alamat</label>
            <textarea id="vm-alamat" rows={3} value={form.alamat} placeholder="Alamat vendor" onChange={(e) => set({ alamat: e.target.value })} />
          </div>
        </div>
        <div className="form-actions" style={{ padding: "16px 0 0", marginTop: 14 }}>
          <button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Batal</button>
          <button type="submit" className="primary-button" disabled={saving}>{saving ? "Menyimpan…" : "Simpan"}</button>
        </div>
      </form>
    </Modal>
  );
}
