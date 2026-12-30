"use client";

import { useState } from "react";

import { Modal } from "@/components/ui/modal";
import { formatRupiah } from "@/lib/format-rupiah";
import {
  DEFAULT_TERMS,
  MAX_RFQ_VENDORS,
  letterTotal,
  todayWib,
  unorderedItems,
  type ApprovedPr,
  type LetterType,
  type LetterVendor,
  type PurchaseLetter,
} from "@/lib/purchase-letter";
import { QUOTATION_COMPANIES } from "@/lib/quotation";

import { api, send, type Json } from "../shared";

export type Letter = Json<PurchaseLetter> & { _id: string };

type FormProps = { pr: ApprovedPr; onClose: () => void; onSaved: (numbers: string[]) => void };

const benderaNames = (items: { company: string }[]) =>
  [...new Set(items.map((i) => QUOTATION_COMPANIES.find((c) => c.key === i.company)?.name ?? i.company))].join(", ");

const EMPTY_VENDOR: LetterVendor = { name: "", pic: "", phone: "", address: "" };

/** Tanggal, alamat, dan syarat: sama untuk RFQ dan PO. Kop surat mengikuti bendera tiap barang. */
function useCommonFields(pr: ApprovedPr, type: LetterType) {
  const [values, setValues] = useState({
    dueDate: "",
    deliveryAddress: pr.lokasiKirim,
    terms: DEFAULT_TERMS[type].join("\n"),
  });
  const bind = (name: keyof typeof values) => ({
    id: `letter-${name}`,
    value: values[name],
    required: true,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [name]: e.target.value })),
  });
  const fields = (
    <>
      <div className="field">
        <label htmlFor="letter-dueDate">{type === "RFQ" ? "Batas balasan vendor" : "Barang tiba paling lambat"}</label>
        <input type="date" min={todayWib(new Date())} {...bind("dueDate")} />
      </div>
      <div className="field wide">
        <label htmlFor="letter-deliveryAddress">Alamat pengiriman</label>
        <input {...bind("deliveryAddress")} />
      </div>
      <div className="field wide">
        <label htmlFor="letter-terms">Syarat dan ketentuan (satu per baris)</label>
        <textarea rows={4} {...bind("terms")} required={false} />
      </div>
    </>
  );
  return { values, fields };
}

function useSubmit(onSaved: FormProps["onSaved"]) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (body: unknown) => {
    setBusy(true);
    setError("");
    try {
      const res = await api<{ data: { numbers: string[] } }>("/api/mpms/purchasing", send("POST", body));
      onSaved(res.data.numbers);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

function Actions({ busy, error, label, onClose }: { busy: boolean; error: string; label: string; onClose: () => void }) {
  return (
    <>
      {error && <p className="section-note negative" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Batal</button>
        <button type="submit" className="primary-button" disabled={busy}>{busy ? "Membuat…" : label}</button>
      </div>
    </>
  );
}

export function RfqForm({ pr, onClose, onSaved, vendors: master }: FormProps & { vendors: LetterVendor[] }) {
  const common = useCommonFields(pr, "RFQ");
  const { busy, error, submit } = useSubmit(onSaved);
  const [vendors, setVendors] = useState<LetterVendor[]>([EMPTY_VENDOR]);

  const update = (index: number, patch: Partial<LetterVendor>) =>
    setVendors((list) => list.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  // Nama yang cocok dengan data supplier mengisi kontaknya otomatis; nama lain tetap boleh.
  const rename = (index: number, name: string) => update(index, master.find((m) => m.name === name) ?? { name });

  return (
    <Modal title="Buat RFQ" kicker={pr.prNumber} onClose={onClose} busy={busy} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit({ type: "RFQ", prNumber: pr.prNumber, ...common.values, vendors });
        }}
      >
        <p className="section-note">
          Satu surat dibuat untuk tiap vendor per bendera, berisi {pr.items.length} barang PR ({benderaNames(pr.items)}). Disarankan minimal 2 vendor.
        </p>
        <datalist id="vendor-list">
          {master.map((m, i) => <option key={`${m.name}-${i}`} value={m.name} />)}
        </datalist>
        {vendors.map((vendor, index) => (
          <div className="form-grid letter-vendor" key={index}>
            <div className="field">
              <label htmlFor={`vendor-${index}`}>Vendor {index + 1}</label>
              <input id={`vendor-${index}`} list="vendor-list" placeholder="Ketik atau pilih nama vendor" required value={vendor.name} onChange={(e) => rename(index, e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`pic-${index}`}>Nama PIC</label>
              <input id={`pic-${index}`} value={vendor.pic} onChange={(e) => update(index, { pic: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor={`phone-${index}`}>No. telepon</label>
              <input id={`phone-${index}`} value={vendor.phone} onChange={(e) => update(index, { phone: e.target.value })} />
            </div>
            <div className="field wide">
              <label htmlFor={`address-${index}`}>Alamat vendor</label>
              <input id={`address-${index}`} value={vendor.address} onChange={(e) => update(index, { address: e.target.value })} />
              {vendors.length > 1 && (
                <button type="button" className="link-button" onClick={() => setVendors((l) => l.filter((_, i) => i !== index))}>Hapus vendor {index + 1}</button>
              )}
            </div>
          </div>
        ))}
        {vendors.length < MAX_RFQ_VENDORS && (
          <button type="button" className="link-button" onClick={() => setVendors((l) => [...l, EMPTY_VENDOR])}>+ Tambah vendor</button>
        )}
        <div className="form-grid letter-common">{common.fields}</div>
        <Actions busy={busy} error={error} label="Generate RFQ" onClose={onClose} />
      </form>
    </Modal>
  );
}

export function PoForm({ pr, letters, onClose, onSaved }: FormProps & { letters: Letter[] }) {
  const common = useCommonFields(pr, "PO");
  const { busy, error, submit } = useSubmit(onSaved);
  // Satu vendor bisa punya beberapa RFQ (satu per bendera).
  const vendorNames = [...new Set(letters.filter((l) => l.type === "RFQ" && l.status === "AKTIF").map((l) => l.vendor.name))];
  const open = unorderedItems(pr, letters as unknown as PurchaseLetter[]);
  const [vendorName, setVendorName] = useState(vendorNames.length === 1 ? vendorNames[0] : "");
  const [picked, setPicked] = useState(() => new Set(open.map((i) => i.itemId)));
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(open.map((i) => [i.itemId, i.estimasiHpp ? String(i.estimasiHpp) : ""])),
  );
  const chosen = open.filter((i) => picked.has(i.itemId));
  const total = letterTotal({ items: chosen.map((i) => ({ ...i, harga: Number(prices[i.itemId]) || 0 })) });

  const toggle = (id: string) =>
    setPicked((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <Modal title="Buat PO" kicker={pr.prNumber} onClose={onClose} busy={busy} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit({
            type: "PO",
            prNumber: pr.prNumber,
            ...common.values,
            vendorName,
            items: chosen.map((i) => ({ itemId: i.itemId, harga: Number(prices[i.itemId]) })),
          });
        }}
      >
        <div className="form-grid">
          <div className="field wide">
            <label htmlFor="po-vendor">Vendor terpilih (dari RFQ)</label>
            <select id="po-vendor" required value={vendorName} onChange={(e) => setVendorName(e.target.value)}>
              <option value="">Pilih vendor</option>
              {vendorNames.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
        </div>
        <p className="section-note">Centang barang yang dipesan ke vendor ini, lalu isi harga satuan sesuai balasan RFQ. Barang beda bendera otomatis menjadi PO terpisah.</p>
        {open.map((item) => (
          <div className="letter-line" key={item.itemId}>
            <label>
              <input type="checkbox" checked={picked.has(item.itemId)} onChange={() => toggle(item.itemId)} />
              <span>{item.nama}<span className="cell-note">{item.qty.toLocaleString("id-ID")} {item.satuan} · {benderaNames([item])}</span></span>
            </label>
            <input
              type="number"
              min={1}
              inputMode="numeric"
              aria-label={`Harga satuan ${item.nama}`}
              placeholder="Harga satuan (Rp)"
              disabled={!picked.has(item.itemId)}
              required={picked.has(item.itemId)}
              value={prices[item.itemId]}
              onChange={(e) => setPrices((p) => ({ ...p, [item.itemId]: e.target.value }))}
            />
          </div>
        ))}
        <p className="section-note"><strong>Total PO: {formatRupiah(total)}</strong></p>
        <div className="form-grid letter-common">{common.fields}</div>
        <Actions busy={busy} error={error} label="Generate PO" onClose={onClose} />
      </form>
    </Modal>
  );
}
