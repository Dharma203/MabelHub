"use client";

import { hasSuperView } from "@/lib/roles";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  Loader2,
  Pencil,
  Plus,
  Search,
  SearchX,
  Trash2,
} from "lucide-react";

import { Toast } from "@/components/Toast";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  backupFamily,
  categoryLabel,
  SPECIALIST_CATEGORIES,
  type SpecialistCategory,
} from "@/lib/roles";

type Mapping = {
  _id: string;
  subKategori: string;
  group: SpecialistCategory;
  picUtamaId: string | null;
  picBackupId: string | null;
  /** Kosong pada data lama yang hanya punya picBackupId. */
  picBackupIds?: string[];
};

type Specialist = {
  _id: string;
  fullName: string;
  username: string;
  role: string;
  isActive?: boolean;
  specialistCategories?: SpecialistCategory[];
};

type Form = { group: SpecialistCategory | ""; picUtamaId: string; picBackupIds: string[] };

type Row = { key: string; subKategori: string; mapping: Mapping | null };

/** Nilai filter untuk sub kategori yang belum punya kategori. */
const UNMAPPED = "UNMAPPED";

/** Sama dengan toKey di server: kunci unik sub kategori. */
const toKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

const SELECT_CLASS =
  "h-9 w-full min-w-40 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:bg-slate-50 disabled:text-slate-400";

const HEAD_CLASS = "text-[11px] font-bold tracking-wider text-slate-500 uppercase";

/** Isian kosong berarti kolom itu tidak diubah. */
const EMPTY_BULK: Form = { group: "", picUtamaId: "", picBackupIds: [] };

const savedForm = (m: Mapping | null): Form => ({
  group: m?.group ?? "",
  picUtamaId: m?.picUtamaId ?? "",
  // Diurutkan agar urutan centang tidak dianggap perubahan.
  picBackupIds: [...(m?.picBackupIds ?? (m?.picBackupId ? [m.picBackupId] : []))].sort(),
});

async function readJson(url: string, init?: RequestInit) {
  const res = await fetch(url, { cache: "no-store", ...init });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error ?? "Permintaan gagal");
  return json;
}

/** Dropdown centang untuk memilih beberapa PIC backup. */
function BackupPicker({
  label,
  options,
  value,
  onChange,
  disabled,
  emptyLabel = "Belum ada",
}: {
  emptyLabel?: string;
  label: string;
  options: Specialist[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled: boolean;
}) {
  const names = options
    .filter((u) => value.includes(u._id))
    .map((u) => u.fullName || u.username);
  const summary =
    names.length === 0
      ? emptyLabel
      : names.length === 1
        ? names[0]
        : `${names.length} akun dipilih`;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={label}
          title={names.join(", ") || undefined}
          className={`${SELECT_CLASS} flex max-w-56 items-center justify-between gap-2 text-left`}
        >
          <span className="truncate">{summary}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2">
        {options.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs text-slate-500">
            Tidak ada akun yang bisa dipilih
          </p>
        ) : (
          <div role="group" aria-label={label} className="max-h-56 overflow-y-auto">
            {options.map((u) => (
              <label
                key={u._id}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={value.includes(u._id)}
                  onChange={(e) =>
                    onChange(
                      e.target.checked
                        ? [...value, u._id].sort()
                        : value.filter((id) => id !== u._id),
                    )
                  }
                  className="h-4 w-4 shrink-0 rounded border-slate-300"
                />
                <span className="truncate">{u.fullName || u.username}</span>
              </label>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export default function CategoryPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();

  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [subKategori, setSubKategori] = useState<string[]>([]);
  const [specialists, setSpecialists] = useState<Specialist[]>([]);
  /** Perubahan yang belum disimpan, per baris. */
  const [drafts, setDrafts] = useState<Record<string, Form>>({});
  const [categories, setCategories] = useState<string[]>([...SPECIALIST_CATEGORIES]);
  /** Form tambah yang sedang terbuka. */
  const [adding, setAdding] = useState<"kategori" | "sub" | null>(null);
  const [newName, setNewName] = useState("");
  const [newGroup, setNewGroup] = useState("");
  const [creating, setCreating] = useState(false);
  /** Baris yang namanya sedang diedit. */
  const [renaming, setRenaming] = useState<{ key: string; name: string } | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [bulk, setBulk] = useState<Form>(EMPTY_BULK);
  /** Jumlah baris yang sudah diproses saat bulk update berjalan; null = tidak berjalan. */
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) {
      router.replace("/");
      return;
    }
    if (!hasSuperView(user.role)) router.replace("/dashboard");
  }, [sessionLoading, user, router]);

  const load = useCallback(async (keepError = false) => {
    try {
      const [maps, params, users, cats] = await Promise.all([
        readJson("/api/category-mappings"),
        readJson("/api/parameters"),
        readJson("/api/users"),
        readJson("/api/categories"),
      ]);
      if (cats.data?.length) {
        setCategories(cats.data.map((c: { key: string }) => c.key));
      }
      setMappings(maps.data ?? []);
      setSubKategori(params.data?.sub_kategori ?? []);
      setSpecialists(
        ((users.data ?? []) as Specialist[]).filter(
          (u) => u.role === "ADMIN_SPECIALIST" && u.isActive !== false,
        ),
      );
      if (!keepError) setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, []);

  /** Muat ulang tanpa menghapus pesan error yang sedang tampil. */
  const reload = useCallback(() => load(true), [load]);

  useEffect(() => {
    if (hasSuperView(user?.role)) void load();
  }, [user, load]);

  /** Semua sub kategori: yang sudah dipetakan plus daftar di Parameter. */
  const rows = useMemo<Row[]>(() => {
    const byKey = new Map<string, Row>();
    for (const m of mappings) {
      const key = toKey(m.subKategori);
      byKey.set(key, { key, subKategori: m.subKategori, mapping: m });
    }
    for (const name of subKategori) {
      const key = toKey(name);
      if (key && !byKey.has(key)) {
        byKey.set(key, { key, subKategori: name.trim(), mapping: null });
      }
    }
    return [...byKey.values()].sort((a, b) =>
      a.subKategori.localeCompare(b.subKategori, "id"),
    );
  }, [mappings, subKategori]);

  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of rows) {
      const k = r.mapping?.group ?? UNMAPPED;
      out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  }, [rows]);

  const visible = rows.filter(
    (r) =>
      (!filter || (r.mapping?.group ?? UNMAPPED) === filter) &&
      r.key.includes(toKey(search)),
  );

  /** PIC yang boleh dipilih: utama harus sekategori, backup boleh sekeluarga. */
  const picOptions = (group: SpecialistCategory, backup: boolean) => {
    const allowed = backup ? backupFamily(group) : [group];
    return specialists.filter((u) =>
      u.specialistCategories?.some((c) => allowed.includes(c)),
    );
  };

  // Hanya baris yang terlihat yang diubah, supaya filter tidak menyembunyikan sasaran.
  const targets = visible.filter((r) => selected.includes(r.key));
  const allSelected = visible.length > 0 && targets.length === visible.length;
  /** Kategori acuan pilihan PIC: yang dipilih di bulk, atau kategori bersama semua baris terpilih. */
  const bulkGroup: SpecialistCategory | "" =
    bulk.group ||
    (targets.length && targets.every((r) => r.mapping?.group === targets[0].mapping?.group)
      ? (targets[0].mapping?.group ?? "")
      : "");
  const bulkChanged = !!(bulk.group || bulk.picUtamaId || bulk.picBackupIds.length);

  /** Nilai akhir satu baris setelah isian bulk diterapkan. */
  function bulkForm(row: Row): Form {
    const saved = savedForm(row.mapping);
    const group = bulk.group || saved.group;
    // Pindah kategori: PIC lama tidak berlaku, pakai PIC yang lazim di kategori tujuan.
    const base =
      group === saved.group
        ? saved
        : savedForm(mappings.find((m) => m.group === group && m.picUtamaId) ?? null);
    const picUtamaId = bulk.picUtamaId || base.picUtamaId;
    const backups = bulk.picBackupIds.length ? bulk.picBackupIds : base.picBackupIds;
    return { group, picUtamaId, picBackupIds: backups.filter((id) => id !== picUtamaId) };
  }

  async function applyBulk() {
    if (!window.confirm(`Terapkan perubahan ke ${targets.length} sub kategori?`)) return;
    const failed: Row[] = [];
    let reason = "";
    setError("");
    for (const [i, row] of targets.entries()) {
      setProgress(i);
      try {
        await persist(row, bulkForm(row));
        discard(row.key);
      } catch (e) {
        failed.push(row);
        reason = e instanceof Error ? e.message : "Gagal menyimpan";
      }
    }
    await load();
    setProgress(null);
    // Yang gagal tetap tercentang supaya bisa dicoba lagi.
    setSelected(failed.map((r) => r.key));
    if (failed.length) {
      setError(
        `${failed.length} gagal disimpan (${failed.map((r) => r.subKategori).join(", ")}): ${reason}`,
      );
    } else {
      setBulk(EMPTY_BULK);
      setToast(`${targets.length} sub kategori diperbarui`);
    }
  }

  function edit(row: Row, patch: Partial<Form>) {
    setDrafts((prev) => ({
      ...prev,
      [row.key]: { ...(prev[row.key] ?? savedForm(row.mapping)), ...patch },
    }));
  }

  /** Ganti kategori sekaligus isi PIC yang sudah lazim di kategori itu. */
  function changeGroup(row: Row, group: SpecialistCategory | "") {
    const sibling = mappings.find((m) => m.group === group && m.picUtamaId);
    const { picUtamaId, picBackupIds } = savedForm(sibling ?? null);
    edit(row, { group, picUtamaId, picBackupIds });
  }

  function discard(key: string) {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function persist(row: Row, form: Form) {
    return readJson(
      row.mapping ? `/api/category-mappings/${row.mapping._id}` : "/api/category-mappings",
      {
        method: row.mapping ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subKategori: row.subKategori,
          group: form.group,
          picUtamaId: form.picUtamaId || null,
          picBackupIds: form.picBackupIds,
        }),
      },
    );
  }

  async function save(row: Row, form: Form) {
    try {
      setBusyKey(row.key);
      setError("");
      await persist(row, form);
      await load();
      discard(row.key);
      setToast(`${row.subKategori} tersimpan`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan");
    } finally {
      setBusyKey("");
    }
  }

  async function rename(row: Row) {
    const name = renaming?.name.trim() ?? "";
    if (!name) return;
    if (name.toUpperCase() === row.subKategori) {
      setRenaming(null);
      return;
    }
    try {
      setBusyKey(row.key);
      setError("");
      const json = await readJson("/api/category-mappings/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: row.subKategori, to: name }),
      });
      await load();
      discard(row.key);
      setSelected((prev) => prev.filter((k) => k !== row.key));
      setRenaming(null);
      // Pencarian lama bisa menyembunyikan nama baru.
      setSearch("");
      const count = json.data?.updatedRequests ?? 0;
      setToast(count ? `Nama diganti, ${count} request ikut diperbarui` : "Nama diganti");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengganti nama");
    } finally {
      setBusyKey("");
    }
  }

  async function remove(row: Row) {
    if (!row.mapping) return;
    const ok = window.confirm(
      `Hapus mapping "${row.subKategori}"? Barang dengan sub kategori ini tidak akan terlihat oleh Admin Specialist mana pun.`,
    );
    if (!ok) return;
    try {
      setBusyKey(row.key);
      setError("");
      await readJson(`/api/category-mappings/${row.mapping._id}`, { method: "DELETE" });
      await load();
      discard(row.key);
      setToast(`Mapping ${row.subKategori} dihapus`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menghapus");
    } finally {
      setBusyKey("");
    }
  }

  function openAdd(kind: "kategori" | "sub") {
    setAdding(kind);
    setNewName("");
    setNewGroup("");
    setError("");
  }

  async function create() {
    const name = newName.trim();
    if (!name || creating) return;
    const post = (url: string, body: object) =>
      readJson(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    try {
      setCreating(true);
      setError("");
      if (adding === "kategori") {
        await post("/api/categories", { name });
        setToast("Kategori ditambahkan");
      } else {
        if (rows.some((r) => r.key === toKey(name))) {
          throw new Error(`Sub kategori "${name}" sudah ada`);
        }
        // Parameter menyimpan huruf besar; mapping disamakan.
        const upper = name.toUpperCase();
        await post("/api/parameters", { key: "sub_kategori", value: upper });
        if (newGroup) {
          const sibling = mappings.find((m) => m.group === newGroup && m.picUtamaId);
          await persist(
            { key: toKey(upper), subKategori: upper, mapping: null },
            { ...savedForm(sibling ?? null), group: newGroup },
          );
        }
        // Tampilkan baris yang baru dibuat.
        setFilter("");
        setSearch(upper);
        setToast("Sub kategori ditambahkan");
      }
      setAdding(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menambahkan");
    } finally {
      // Dimuat ulang juga saat gagal sebagian, mis. sub kategori tersimpan tapi mapping-nya tidak.
      setCreating(false);
      await reload();
    }
  }

  const filters = [
    { value: "", label: "Semua", count: rows.length },
    { value: UNMAPPED, label: "Belum dipetakan", count: counts[UNMAPPED] ?? 0 },
    ...categories.map((g) => ({
      value: g,
      label: categoryLabel(g),
      count: counts[g] ?? 0,
    })),
  ];

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Category</h1>
            <p className="mt-2 max-w-2xl text-sm font-medium text-slate-500">
              Tentukan kategori dan PIC untuk setiap sub kategori.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => openAdd("kategori")}
              className="bg-white font-semibold"
            >
              <Plus className="h-4 w-4" aria-hidden />
              Tambah kategori
            </Button>
            <Button type="button" onClick={() => openAdd("sub")} className="font-semibold">
              <Plus className="h-4 w-4" aria-hidden />
              Tambah sub-kategori
            </Button>
          </div>
        </header>

        {error ? <ErrorNotice className="mt-4" message={error} onRetry={() => void load()} /> : null}

        {adding ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
            className="mt-4 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:px-6"
          >
            <label className="w-full space-y-1 text-xs font-semibold text-slate-600 sm:w-72">
              {adding === "kategori" ? "Nama kategori baru" : "Nama sub-kategori baru"}
              <Input
                autoFocus
                required
                maxLength={adding === "kategori" ? 40 : 100}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>
            {adding === "sub" ? (
              <label className="space-y-1 text-xs font-semibold text-slate-600">
                Masuk kategori
                <select
                  className={`${SELECT_CLASS} block`}
                  value={newGroup}
                  onChange={(e) => setNewGroup(e.target.value)}
                >
                  <option value="">Petakan nanti</option>
                  {categories.map((g) => (
                    <option key={g} value={g}>
                      {categoryLabel(g)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <Button type="submit" disabled={creating || !newName.trim()}>
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
              Tambahkan
            </Button>
            <Button type="button" variant="ghost" disabled={creating} onClick={() => setAdding(null)}>
              Tutup
            </Button>
            {adding === "kategori" ? (
              <p className="w-full text-xs text-slate-500">
                Setelah dibuat, berikan kategori ini ke akun Admin Specialist di menu Add User
                supaya bisa dipilih sebagai PIC.
              </p>
            ) : null}
          </form>
        ) : null}

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="space-y-3 border-b border-slate-100 p-4 sm:px-6">
            <div className="relative sm:max-w-sm">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari sub kategori"
                aria-label="Cari sub kategori"
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {filters.map((f) => (
                <Button
                  key={f.value}
                  type="button"
                  size="sm"
                  variant={filter === f.value ? "primary" : "outline"}
                  aria-pressed={filter === f.value}
                  onClick={() => setFilter(f.value)}
                  className="font-semibold"
                >
                  {f.label}
                  <span className="tabular-nums opacity-70">{f.count}</span>
                </Button>
              ))}
            </div>
          </div>

          {targets.length ? (
            <div
              role="region"
              aria-label="Bulk update"
              className="flex flex-wrap items-end gap-3 border-b border-slate-100 bg-blue-50/60 p-4 sm:px-6"
            >
              <p className="w-full text-sm font-bold text-slate-800">
                {targets.length} sub kategori dipilih
                <span className="ml-2 font-medium text-slate-500">
                  Kolom yang dibiarkan &quot;Tidak diubah&quot; tetap seperti semula.
                </span>
              </p>
              <label className="space-y-1 text-xs font-semibold text-slate-600">
                Kategori
                <select
                  className={SELECT_CLASS}
                  aria-label="Bulk kategori"
                  value={bulk.group}
                  disabled={progress !== null}
                  onChange={(e) =>
                    setBulk({ ...EMPTY_BULK, group: e.target.value as SpecialistCategory | "" })
                  }
                >
                  <option value="">Tidak diubah</option>
                  {categories.map((g) => (
                    <option key={g} value={g}>
                      {categoryLabel(g)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold text-slate-600">
                PIC utama
                <select
                  className={SELECT_CLASS}
                  aria-label="Bulk PIC utama"
                  value={bulk.picUtamaId}
                  disabled={progress !== null || !bulkGroup}
                  onChange={(e) =>
                    setBulk({
                      ...bulk,
                      picUtamaId: e.target.value,
                      picBackupIds: bulk.picBackupIds.filter((id) => id !== e.target.value),
                    })
                  }
                >
                  <option value="">Tidak diubah</option>
                  {bulkGroup
                    ? picOptions(bulkGroup, false).map((u) => (
                        <option key={u._id} value={u._id}>
                          {u.fullName || u.username}
                        </option>
                      ))
                    : null}
                </select>
              </label>
              <div className="space-y-1 text-xs font-semibold text-slate-600">
                <p>PIC backup</p>
                <BackupPicker
                  label="Bulk PIC backup"
                  emptyLabel="Tidak diubah"
                  disabled={progress !== null || !bulkGroup}
                  options={
                    bulkGroup
                      ? picOptions(bulkGroup, true).filter((u) => u._id !== bulk.picUtamaId)
                      : []
                  }
                  value={bulk.picBackupIds}
                  onChange={(picBackupIds) => setBulk({ ...bulk, picBackupIds })}
                />
              </div>
              <Button
                type="button"
                disabled={progress !== null || !bulkChanged}
                onClick={() => void applyBulk()}
              >
                {progress !== null ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : null}
                {progress !== null
                  ? `Menyimpan ${progress + 1}/${targets.length}`
                  : `Terapkan ke ${targets.length}`}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={progress !== null}
                onClick={() => {
                  setSelected([]);
                  setBulk(EMPTY_BULK);
                }}
              >
                Batal pilih
              </Button>
              {!bulkGroup ? (
                <p className="w-full text-xs text-slate-500">
                  Pilih kategori dulu untuk mengatur PIC, karena baris terpilih beda kategori atau
                  belum dipetakan.
                </p>
              ) : null}
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center gap-2 p-6 text-sm font-semibold text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Memuat sub kategori...
            </div>
          ) : visible.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Tidak ada sub kategori"
              description="Ubah pencarian atau pilih filter lain."
              className="py-10"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                  <TableHead className="w-10 pl-6">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua"
                      checked={allSelected}
                      disabled={progress !== null}
                      onChange={() => {
                        setSelected(allSelected ? [] : visible.map((r) => r.key));
                        setBulk(EMPTY_BULK);
                      }}
                      className="h-4 w-4 rounded border-slate-300 align-middle"
                    />
                  </TableHead>
                  <TableHead className={HEAD_CLASS}>Sub kategori</TableHead>
                  <TableHead className={HEAD_CLASS}>Kategori</TableHead>
                  <TableHead className={HEAD_CLASS}>PIC utama</TableHead>
                  <TableHead className={HEAD_CLASS}>PIC backup</TableHead>
                  <TableHead className={`${HEAD_CLASS} pr-6 text-right`}>Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((row) => {
                  const saved = savedForm(row.mapping);
                  const form = drafts[row.key] ?? saved;
                  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
                  const busy = busyKey === row.key || progress !== null;
                  return (
                    <TableRow key={row.key}>
                      <TableCell className="w-10 pl-6">
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${row.subKategori}`}
                          checked={selected.includes(row.key)}
                          disabled={progress !== null}
                          onChange={(e) => {
                            setSelected((prev) =>
                              e.target.checked
                                ? [...prev, row.key]
                                : prev.filter((k) => k !== row.key),
                            );
                            // Pilihan PIC bergantung pada baris terpilih, jadi diisi ulang.
                            setBulk((prev) => ({ ...EMPTY_BULK, group: prev.group }));
                          }}
                          className="h-4 w-4 rounded border-slate-300 align-middle"
                        />
                      </TableCell>
                      <TableCell className="font-semibold whitespace-normal text-slate-800">
                        {renaming?.key === row.key ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void rename(row);
                            }}
                            className="flex min-w-72 items-center gap-1.5"
                          >
                            <Input
                              autoFocus
                              required
                              maxLength={100}
                              aria-label={`Nama baru ${row.subKategori}`}
                              value={renaming.name}
                              disabled={busy}
                              onChange={(e) => setRenaming({ key: row.key, name: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") setRenaming(null);
                              }}
                              className="h-9"
                            />
                            <Button type="submit" size="sm" disabled={busy || !renaming.name.trim()}>
                              {busy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                              ) : null}
                              Ganti
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => setRenaming(null)}
                            >
                              Batal
                            </Button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-1">
                            <span>{row.subKategori}</span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => setRenaming({ key: row.key, name: row.subKategori })}
                              aria-label={`Edit nama ${row.subKategori}`}
                              title="Edit nama"
                              className="text-slate-400 hover:text-slate-700"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <select
                          className={SELECT_CLASS}
                          aria-label={`Kategori ${row.subKategori}`}
                          value={form.group}
                          disabled={busy}
                          onChange={(e) =>
                            changeGroup(row, e.target.value as SpecialistCategory | "")
                          }
                        >
                          <option value="" disabled>
                            Belum dipetakan
                          </option>
                          {categories.map((g) => (
                            <option key={g} value={g}>
                              {categoryLabel(g)}
                            </option>
                          ))}
                        </select>
                      </TableCell>
                      <TableCell>
                        <select
                          className={SELECT_CLASS}
                          aria-label={`PIC utama ${row.subKategori}`}
                          value={form.picUtamaId}
                          disabled={busy || !form.group}
                          onChange={(e) =>
                            edit(row, {
                              picUtamaId: e.target.value,
                              // Orang yang sama tidak boleh sekaligus utama dan backup.
                              picBackupIds: form.picBackupIds.filter((id) => id !== e.target.value),
                            })
                          }
                        >
                          <option value="">Belum ada</option>
                          {form.group
                            ? picOptions(form.group, false).map((u) => (
                                <option key={u._id} value={u._id}>
                                  {u.fullName || u.username}
                                </option>
                              ))
                            : null}
                        </select>
                      </TableCell>
                      <TableCell>
                        <BackupPicker
                          label={`PIC backup ${row.subKategori}`}
                          disabled={busy || !form.group}
                          options={
                            form.group
                              ? picOptions(form.group, true).filter(
                                  (u) => u._id !== form.picUtamaId,
                                )
                              : []
                          }
                          value={form.picBackupIds}
                          onChange={(picBackupIds) => edit(row, { picBackupIds })}
                        />
                      </TableCell>
                      <TableCell className="pr-6">
                        <div className="flex items-center justify-end gap-1.5">
                          {dirty ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => discard(row.key)}
                              >
                                Batal
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                disabled={busy || !form.group}
                                onClick={() => void save(row, form)}
                              >
                                {busy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                                ) : null}
                                Simpan
                              </Button>
                            </>
                          ) : row.mapping ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => void remove(row)}
                              aria-label={`Hapus mapping ${row.subKategori}`}
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden />
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </section>
      </div>

      {toast ? <Toast message={toast} onDone={() => setToast("")} /> : null}
    </div>
  );
}
