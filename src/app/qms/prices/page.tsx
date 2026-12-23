"use client";

import { useMemo, useState } from "react";

import { idr } from "@/lib/qms-tasks";

import { useQms } from "../qms-context";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { SELECT_STYLES } from "../product-details-table";
import { PageState } from "../qms-ui";

const PREVIEW: React.CSSProperties = { display: "block", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

/** Referensi harga dari item request e-proc yang sudah ada (harga vendor, harga tayang, perusahaan/vendor). */
export default function PricesPage() {
  const { tasks } = useQms();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [bendera, setBendera] = useState("");
  const [vendor, setVendor] = useState("");
  const [spec, setSpec] = useState<{ title: string; text: string } | null>(null);

  const all = useMemo(() => {
    // Satu baris per item + vendor: ambil dari request terbaru.
    const latest = new Map<string, { t: (typeof tasks)[number]; it: (typeof tasks)[number]["items"][number]; at: number }>();
    for (const t of tasks) {
      const at = t.requestDate ? new Date(t.requestDate).getTime() || 0 : 0;
      for (const it of t.items) {
        if (!(Number(it.hargaPenawaran) > 0 || Number(it.hargaTayang) > 0)) continue;
        const key = [it.merek, it.subKategori, it.spesifikasi, it.vendorAdminItem].map((v) => (v ?? "").trim().toLowerCase()).join("|");
        const cur = latest.get(key);
        if (!cur || at > cur.at) latest.set(key, { t, it, at });
      }
    }
    return [...latest.values()];
  }, [tasks]);

  const options = useMemo(() => {
    const uniq = (pick: (r: (typeof all)[number]) => string | undefined) =>
      [...new Set(all.map(pick).map((v) => (v ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
    return {
      category: uniq((r) => r.t.categoryLabel),
      subCategory: uniq((r) => r.it.subKategori),
      bendera: uniq((r) => r.it.perusahaanAdminItem),
      vendor: uniq((r) => r.it.vendorAdminItem),
    };
  }, [all]);

  const rows = useMemo(() => {
    // Setiap kata harus ada di salah satu kolom; spesifikasi dicari utuh (bukan teks pratinjau yang terpotong).
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const is = (value: string | undefined, picked: string) => !picked || (value ?? "").trim() === picked;
    return all.filter(
      ({ t, it }) =>
        is(t.categoryLabel, category) && is(it.subKategori, subCategory) && is(it.perusahaanAdminItem, bendera) && is(it.vendorAdminItem, vendor) &&
        (!words.length || (() => {
          const hay = [it.merek, it.subKategori, it.spesifikasi, t.categoryLabel, it.perusahaanAdminItem, it.vendorAdminItem].join(" ").toLowerCase().replace(/\s+/g, " ");
          return words.every((w) => hay.includes(w));
        })()),
    );
  }, [all, q, category, subCategory, bendera, vendor]);

  const FILTER: React.CSSProperties = { width: 180, flex: "0 0 auto" };
  const searchable = (id: string, label: string, list: string[], value: string, set: (v: string) => void) => (
    <div className="field price-filter" style={FILTER}>
      <label htmlFor={id}>{label}</label>
      <div className="rs-wrap">
      <SearchableSelect
        instanceId={id}
        inputId={id}
        isClearable
        styles={SELECT_STYLES}
        noOptionsMessage={() => `${label} tidak ditemukan`}
        value={value}
        onChange={set}
        placeholder={`Semua ${label.toLowerCase()}`}
        options={list.map((v) => ({ value: v, label: v }))}
      />
      </div>
    </div>
  );
  const plain = (id: string, label: string, list: string[], value: string, set: (v: string) => void) => (
    <div className="field price-filter" style={FILTER}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">Semua {label.toLowerCase()}</option>
        {list.map((v) => <option key={v} value={v}>{v}</option>)}
      </select>
    </div>
  );

  return (
    <PageState>
      <Panel
        kicker="Referensi harga"
        title={`Price Database (${rows.length})`}
        actions={
          <div className="price-filters" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end", justifyContent: "flex-end" }}>
            {plain("pf-category", "Category", options.category, category, setCategory)}
            {searchable("pf-sub", "Sub Category", options.subCategory, subCategory, setSubCategory)}
            {plain("pf-bendera", "Bendera", options.bendera, bendera, setBendera)}
            {searchable("pf-vendor", "Vendor", options.vendor, vendor, setVendor)}
            <div className="field price-search" style={{ flex: "1 1 220px", minWidth: 200 }}>
              <label>Cari Data</label>
              <SearchBox bare value={q} onChange={setQ} label="Cari data harga" placeholder="Produk, merek, spec, vendor" />
            </div>
          </div>
        }
      >
        <DataTable
          rows={rows}
          rowKey={({ t, it }) => `${t.key}-${it.id}`}
          empty="Belum ada data harga."
          head={["Merek", "Category", "Sub Category", "Spec", "Bendera", "Vendor", "Harga Vendor", "Harga Tayang", "Link Tayang"]}
          row={({ t, it }) => [
            it.merek || "-",
            t.categoryLabel,
            it.subKategori || "-",
            it.spesifikasi?.trim() ? (
              <button
                type="button"
                className="link-button"
                style={{ ...PREVIEW, textAlign: "left" }}
                title="Klik untuk melihat spec lengkap"
                onClick={() => setSpec({ title: [it.merek, it.subKategori].filter(Boolean).join(" · ") || "Spec", text: it.spesifikasi ?? "" })}
              >
                {it.spesifikasi}
              </button>
            ) : "-",
            it.perusahaanAdminItem || "-",
            it.vendorAdminItem || "-",
            Number(it.hargaPenawaran) > 0 ? idr(it.hargaPenawaran) : "-",
            Number(it.hargaTayang) > 0 ? idr(it.hargaTayang) : "-",
            it.linkInaproc?.trim() ? (
              <a href={it.linkInaproc} target="_blank" rel="noopener noreferrer" style={PREVIEW} title={it.linkInaproc}>{it.linkInaproc}</a>
            ) : "-",
          ]}
        />
      </Panel>
      {spec && (
        <Modal title="Spesifikasi" kicker={spec.title} onClose={() => setSpec(null)}>
          <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 13, lineHeight: 1.6 }}>{spec.text}</p>
        </Modal>
      )}
    </PageState>
  );
}
