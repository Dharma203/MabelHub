"use client";

import { Check, Loader2, Save } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { ContentCard } from "@/components/metronic/content-card";
import { PageHeader } from "@/components/metronic/page-header";
import { useSession } from "@/components/session/SessionProvider";
import { Toast } from "@/components/Toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ROLE_LABELS, isRole } from "@/lib/roles";
import { SALES_SEGMENTS, allowsMultiSegment, type SalesSegment } from "@/lib/sales-segment";

type Row = { userId: string; fullName: string; username: string; role: string; isActive: boolean; roleSegmen: SalesSegment[] };

/** Radix Select tidak menerima value kosong. */
const NONE = "NONE";

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export default function MappingSegmenSalesPage() {
  const { user, loading: sessionLoading } = useSession();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [toast, setToast] = useState("");
  const [saving, setSaving] = useState(false);
  /** Pilihan yang belum disimpan, per userId. */
  const [edits, setEdits] = useState<Record<string, SalesSegment[]>>({});
  const changed = Object.keys(edits).length;

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/sales-segment-mapping", { cache: "no-store", credentials: "include" });
      const json = (await res.json().catch(() => ({}))) as { data?: Row[]; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal memuat data");
      setRows(json.data);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat data");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- muat data awal sekali dari API
    if (user?.role === "SUPERADMIN") void load();
  }, [user?.role, load]);

  function pick(row: Row, next: SalesSegment[]) {
    setEdits((prev) => {
      const rest = { ...prev };
      delete rest[row.userId];
      return next.join() === row.roleSegmen.join() ? rest : { ...rest, [row.userId]: next };
    });
  }

  async function save() {
    setSaving(true);
    setSaveError("");
    const pending = Object.entries(edits);
    const results = await Promise.allSettled(
      pending.map(async ([userId, roleSegmen]) => {
        const res = await fetch("/api/sales-segment-mapping", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, roleSegmen }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(json.error ?? "Gagal menyimpan");
        return userId;
      }),
    );
    const saved = new Set(results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])));
    setRows((prev) => prev?.map((r) => (saved.has(r.userId) ? { ...r, roleSegmen: edits[r.userId] } : r)) ?? prev);
    // Yang gagal tetap tertunda agar bisa disimpan ulang.
    setEdits(Object.fromEntries(pending.filter(([userId]) => !saved.has(userId))));
    const failed = results.find((r) => r.status === "rejected");
    if (failed) setSaveError(`${pending.length - saved.size} segmen gagal disimpan: ${(failed.reason as Error).message}`);
    if (saved.size) setToast(`${saved.size} segmen sales disimpan`);
    setSaving(false);
  }

  if (sessionLoading) return <div className="p-6"><Loader2 className="size-4 animate-spin" aria-label="Memuat" /></div>;
  if (user?.role !== "SUPERADMIN") {
    return (
      <div className="p-6">
        <EmptyState title="Tidak berwenang" description="Hanya Superadmin yang dapat mengatur mapping segmen sales." />
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <PageHeader
        title="Mapping Segmen Sales"
        description="Segmen sales menentukan harga produk di SPH Mandiri: B2B memakai Harga Partner, B2G memakai Harga Tayang, B2C memakai Harga Retail. Leader Sales boleh memilih lebih dari satu; harganya mengikuti segmen usulan. Pilih segmen lalu klik Simpan."
        breadcrumbs={[{ label: "Manajemen" }, { label: "Mapping Segmen Sales" }]}
      />
      <ContentCard>
        {saveError && <ErrorNotice className="m-4" message={saveError} />}
        {error ? (
          <ErrorNotice className="m-4" message={error} onRetry={() => void load()} />
        ) : !rows ? (
          <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden /> Memuat sales…</div>
        ) : rows.length === 0 ? (
          <EmptyState title="Belum ada sales" description="Tambahkan user ber-role Sales atau Leader Sales lebih dulu." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="border-b border-border text-left text-xs text-muted-foreground">
                  <tr>
                    {["Sales", "Role", "Segmen"].map((h) => (
                      <th key={h} scope="col" className="px-5 py-3 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((r) => {
                    const dirty = r.userId in edits;
                    const value = dirty ? edits[r.userId] : r.roleSegmen;
                    const multi = allowsMultiSegment(r.role);
                    return (
                      <tr key={r.userId} className={dirty ? "bg-primary/5" : "transition-colors hover:bg-muted/40"}>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                              {initials(r.fullName)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 font-semibold">
                                {r.fullName}
                                {r.isActive ? null : <Badge variant="secondary" appearance="light" size="sm">Nonaktif</Badge>}
                              </div>
                              <div className="text-xs text-muted-foreground">@{r.username}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          <Badge variant="secondary" appearance="light">{isRole(r.role) ? ROLE_LABELS[r.role] : r.role}</Badge>
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            {multi ? (
                              <div role="group" aria-label={`Segmen ${r.fullName}`} className="flex gap-2">
                                {SALES_SEGMENTS.map((seg) => {
                                  const on = value.includes(seg);
                                  return (
                                    <Button
                                      key={seg}
                                      type="button"
                                      variant={on ? "primary" : "outline"}
                                      aria-pressed={on}
                                      disabled={saving}
                                      className="rounded-xl"
                                      onClick={() => pick(r, SALES_SEGMENTS.filter((x) => (x === seg ? !on : value.includes(x))))}
                                    >
                                      {on ? <Check className="size-4" aria-hidden /> : null}
                                      {seg}
                                    </Button>
                                  );
                                })}
                              </div>
                            ) : (
                              <Select
                                value={value[0] ?? NONE}
                                onValueChange={(v) => pick(r, v === NONE ? [] : [v as SalesSegment])}
                                disabled={saving}
                              >
                                <SelectTrigger aria-label={`Segmen ${r.fullName}`} className="w-48 rounded-xl">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value={NONE}>Belum dipetakan</SelectItem>
                                  {SALES_SEGMENTS.map((seg) => (
                                    <SelectItem key={seg} value={seg}>{seg}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                            {dirty ? <span className="text-xs font-medium text-primary">Belum disimpan</span> : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border px-5 py-4">
              <p className="mr-auto text-sm text-muted-foreground" aria-live="polite">
                {changed ? `${changed} perubahan belum disimpan` : "Tidak ada perubahan"}
              </p>
              <Button type="button" variant="outline" disabled={!changed || saving} onClick={() => setEdits({})}>
                Batalkan
              </Button>
              <Button type="button" disabled={!changed || saving} onClick={() => void save()}>
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
                Simpan
              </Button>
            </div>
          </>
        )}
      </ContentCard>
      {toast && <Toast key={toast} message={toast} onDone={() => setToast("")} />}
    </div>
  );
}
