"use client";

import { FilePlus2, Pencil, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { ErrorBox } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { IconAction } from "@/components/ui/icon-action";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { ToneBadge } from "@/components/ui/tone-badge";
import { fmtDate } from "@/lib/format-date";
import { DOCUMENT_KINDS, DOCUMENT_SLOTS, MAX_SCAN_BYTES, MULTI_DOCUMENT_KINDS, availableKinds, documentRecap } from "@/lib/procurement";

import { api, type ProjectDetail } from "../shared";

type Doc = ProjectDetail["dokumen"][number];
type Kind = Doc["jenis"];
/** `index` dari `total`: urutan file dalam jenis yang sama. */
type Row = { jenis: Kind; doc: Doc | null; index: number; total: number };

const ACCEPT = ".pdf,image/jpeg,image/png,image/webp";

/** Slot wajib tampil walau kosong; jenis lain hanya bila sudah ada dokumennya. */
const toRows = (docs: Doc[]): Row[] =>
  DOCUMENT_KINDS.flatMap((jenis): Row[] => {
    const found = docs.filter((d) => d.jenis === jenis);
    if (found.length) return found.map((doc, index) => ({ jenis, doc, index, total: found.length }));
    return (DOCUMENT_SLOTS as readonly string[]).includes(jenis) ? [{ jenis, doc: null, index: 0, total: 0 }] : [];
  });

/** Keterangan arsip, hanya ditanyakan bila dokumen fisiknya ada. */
const ARCHIVE_FIELDS = [
  { name: "tanggalDiterima", label: "Tanggal dokumen fisik diterima", type: "date" },
  { name: "penanggungJawab", label: "Penerima / penanggung jawab" },
] as const;

function DocumentModal({ url, doc, kinds, onClose, onSaved }: {
  url: string;
  doc: Doc | null;
  kinds: readonly Kind[];
  onClose: () => void;
  onSaved: (project: ProjectDetail) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => ({
    jenis: doc?.jenis ?? kinds[0],
    nomor: doc?.nomor ?? "",
    dokumenFisik: doc?.dokumenFisik ? "ya" : "tidak",
    tanggalDiterima: doc?.tanggalDiterima ?? "",
    penanggungJawab: doc?.penanggungJawab ?? "",
    catatan: doc?.catatan ?? "",
  }));
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const tooBig = !!file && file.size > MAX_SCAN_BYTES;
  const hasPhysical = values.dokumenFisik === "ya";
  const incomplete = !file && !doc?.file && !hasPhysical;
  const set = (name: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [name]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || tooBig || incomplete) return;
    const body = new FormData();
    if (doc) body.set("docId", doc.docId);
    for (const [name, value] of Object.entries(values)) body.set(name, value);
    if (file) body.set("file", file);
    setBusy(true);
    setError("");
    try {
      const json = await api<{ data: ProjectDetail }>(url, { method: "POST", body });
      onSaved(json.data);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal title={doc ? "Ubah dokumen" : "Tambah dokumen"} onClose={onClose} busy={busy}>
      <form onSubmit={submit}>
        {error && <ErrorBox message={error} />}
        <div className="form-grid">
          <div className="field wide">
            <label htmlFor="d-jenis">Jenis dokumen</label>
            <select id="d-jenis" value={values.jenis} onChange={set("jenis")}>
              {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
          {doc?.file ? (
            <p className="section-note">File terunggah: {doc.file.name}. Untuk mengunggah ulang, hapus dokumen ini dahulu.</p>
          ) : (
            <div className="field wide">
              <label htmlFor="d-file">File scan (PDF, JPG, PNG, WebP; maks. 2 MB)</label>
              <input id="d-file" type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              {tooBig && <span className="field-hint negative" role="alert">Ukuran file melebihi 2 MB.</span>}
            </div>
          )}
          <div className="field wide">
            <label htmlFor="d-nomor">Nomor dokumen</label>
            <input id="d-nomor" value={values.nomor} onChange={set("nomor")} />
          </div>
          <div className="field wide">
            <label htmlFor="d-dokumenFisik">Dokumen fisik?</label>
            <select id="d-dokumenFisik" value={values.dokumenFisik} onChange={set("dokumenFisik")}>
              <option value="tidak">Tidak</option>
              <option value="ya">Ya</option>
            </select>
          </div>
          {hasPhysical && ARCHIVE_FIELDS.map((f) => (
            <div className="field wide" key={f.name}>
              <label htmlFor={`d-${f.name}`}>{f.label}</label>
              <input
                id={`d-${f.name}`}
                type={"type" in f ? f.type : "text"}
                value={values[f.name]}
                onChange={set(f.name)}
              />
            </div>
          ))}
          <div className="field wide">
            <label htmlFor="d-catatan">Catatan</label>
            <textarea id="d-catatan" value={values.catatan} onChange={set("catatan")} />
          </div>
        </div>
        {incomplete && <p className="section-note">Unggah file scan atau pilih Ya pada dokumen fisik.</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Batal</button>
          <button type="submit" className="primary-button" disabled={busy || tooBig || incomplete}>{busy ? "Menyimpan…" : "Simpan"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function DokumenTab({ doc, onChange }: { doc: ProjectDetail; onChange: (project: ProjectDetail) => void }) {
  const [editing, setEditing] = useState<Doc | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = `/api/mpms/${doc._id}/dokumen`;
  const picker = useRef<HTMLInputElement>(null);
  const target = useRef<Kind>(DOCUMENT_SLOTS[0]);

  const pick = (jenis: Kind) => {
    target.current = jenis;
    if (picker.current) picker.current.multiple = MULTI_DOCUMENT_KINDS.includes(jenis);
    picker.current?.click();
  };

  const upload = async (files: File[]) => {
    if (files.some((f) => f.size > MAX_SCAN_BYTES)) return setError("Ukuran file scan maksimal 2 MB per file");
    setBusy(true);
    setError("");
    try {
      // Satu per satu: tiap unggahan menaikkan versi proyek.
      for (const file of files) {
        const body = new FormData();
        body.set("jenis", target.current);
        body.set("file", file);
        const json = await api<{ data: ProjectDetail }>(url, { method: "POST", body });
        onChange(json.data);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: Doc) => {
    if (!window.confirm(`Hapus dokumen ${item.nomor || item.jenis}? File scan ikut terhapus.`)) return;
    setBusy(true);
    setError("");
    try {
      const json = await api<{ data: ProjectDetail }>(`${url}?docId=${encodeURIComponent(item.docId)}`, { method: "DELETE" });
      onChange(json.data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      kicker="Arsip"
      title="Dokumen Kontrak"
      actions={<button type="button" className="primary-button" disabled={busy} onClick={() => setEditing("new")}>Tambah dokumen</button>}
    >
      <div className="panel-body">
        <p className="section-note">
          Semua dokumen opsional. Unggah file (PDF, JPG, PNG, WebP; maks. 2 MB), lalu pakai Ubah untuk menandai dokumen fisik yang sudah diarsipkan.
        </p>
        <div className="doc-recap">
          {documentRecap(doc.dokumen).map((r) => (
            <section key={r.label} aria-label={`Rekap ${r.label.toLowerCase()}`}>
              <header>
                <h3>{r.label}</h3>
                <p><strong>{r.done.length}</strong> dari {DOCUMENT_SLOTS.length}</p>
              </header>
              <progress max={DOCUMENT_SLOTS.length} value={r.done.length} aria-label={`${r.label}: ${r.done.length} dari ${DOCUMENT_SLOTS.length}`} />
              {([[r.doneLabel, r.done, "completed"], [r.missingLabel, r.missing, "pending"]] as const).map(([title, kinds, tone]) => (
                <div key={title}>
                  <h4>{title} ({kinds.length})</h4>
                  {kinds.length
                    ? <ul>{kinds.map((k) => <li key={k}><ToneBadge tone={tone}>{k}</ToneBadge></li>)}</ul>
                    : <p>Tidak ada.</p>}
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
      <input
        ref={picker}
        type="file"
        accept={ACCEPT}
        hidden
        aria-label="File dokumen"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void upload(files);
        }}
      />
      {error && <ErrorBox message={error} />}
      <DataTable
        rows={toRows(doc.dokumen)}
        rowKey={(r) => r.doc?.docId ?? r.jenis}
        noPager
        empty="Belum ada dokumen."
        head={["Dokumen", "File scan", "Status dokumen fisik", "Aksi"]}
        row={({ jenis, doc: d, index, total }) => [
          <span key="d">
            <strong>{jenis}</strong>
            {total > 1 && <span className="cell-note">File {index + 1} dari {total}</span>}
            {d?.nomor && <span className="cell-note">{d.nomor}</span>}
          </span>,
          d?.file ? (
            <a key="f" className="text-button" href={`${url}?docId=${encodeURIComponent(d.docId)}`} target="_blank" rel="noreferrer">{d.file.name}</a>
          ) : "Belum ada",
          <span key="p">
            <ToneBadge tone={d?.dokumenFisik ? "completed" : "pending"}>{d?.dokumenFisik ? "Sudah Arsip" : "Belum Arsip"}</ToneBadge>
            {d && (
              <span className="cell-note">
                {[d.tanggalDiterima && `Diterima ${fmtDate(d.tanggalDiterima)}`, d.penanggungJawab, d.catatan].filter(Boolean).join(" · ")}
              </span>
            )}
          </span>,
          <span key="a" className="row-actions">
            {(!d || (index === total - 1 && MULTI_DOCUMENT_KINDS.includes(jenis))) && (
              <IconAction label={`${d ? "Tambah" : "Unggah"} file ${jenis}`} icon={d ? FilePlus2 : Upload} disabled={busy} onClick={() => pick(jenis)} />
            )}
            {d && (
              <>
                <IconAction label={`Ubah ${d.file?.name ?? jenis}`} icon={Pencil} disabled={busy} onClick={() => setEditing(d)} />
                <IconAction label={`Hapus ${d.file?.name ?? jenis}`} icon={Trash2} disabled={busy} onClick={() => void remove(d)} />
              </>
            )}
          </span>,
        ]}
      />
      {editing && (
        <DocumentModal
          url={url}
          doc={editing === "new" ? null : editing}
          kinds={availableKinds(doc.dokumen, editing === "new" ? "" : editing.docId)}
          onClose={() => setEditing(null)}
          onSaved={(project) => {
            onChange(project);
            setEditing(null);
          }}
        />
      )}
    </Panel>
  );
}
