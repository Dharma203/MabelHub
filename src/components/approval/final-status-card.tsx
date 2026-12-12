"use client";

import { useEffect, useState } from "react";
import { Loader2, Pencil, Save } from "lucide-react";

import { ContentCard } from "@/components/metronic/content-card";
import { DrawerFormRow } from "@/components/metronic/drawer";
import { Button } from "@/components/ui/button";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { isFinalStatus } from "@/lib/approval-edit";
import { finalStatusTone, normalizeStatus, statusTone } from "@/lib/e-procurement-status";

const NONE = "none";

/** Card Approval: status akhir request, bisa diisi setelah semua barang Done. */
export function FinalStatusCard({
  requestId,
  statusUsulan,
  statusAkhir,
  allItemsDone,
  onSaved,
}: {
  requestId: string;
  statusUsulan?: string | null;
  statusAkhir: string;
  allItemsDone: boolean;
  onSaved: (statusAkhir: string) => void;
}) {
  // null = mode baca.
  const [draft, setDraft] = useState<string | null>(null);
  const [options, setOptions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/parameters", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as { data?: { status_akhir?: string[] } };
        if (!res.ok) throw new Error();
        setOptions((json.data?.status_akhir ?? []).filter(isFinalStatus));
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Gagal memuat pilihan status akhir");
      });
    return () => controller.abort();
  }, []);

  function cancel() {
    setDraft(null);
    setError("");
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(requestId)}/approval`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusAkhir: draft }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { statusAkhir: string }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan status akhir");
      setDraft(null);
      onSaved(json.data.statusAkhir);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan status akhir");
    } finally {
      setSaving(false);
    }
  }

  // Nilai tersimpan tetap bisa dipilih walau sudah tidak ada di parameter.
  const choices = statusAkhir && !options.includes(statusAkhir) ? [...options, statusAkhir] : options;

  return (
    <ContentCard>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <h2 className="text-sm font-extrabold tracking-tight text-slate-900">Approval</h2>
        {draft === null ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setDraft(statusAkhir)}
            disabled={!allItemsDone}
            title={allItemsDone ? undefined : "Semua barang harus Done dulu"}
          >
            <Pencil className="size-4" aria-hidden />
            Ubah status
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={cancel}>
              Batal
            </Button>
            <Button type="button" disabled={saving || draft === statusAkhir} onClick={() => void save()}>
              {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
              Simpan
            </Button>
          </div>
        )}
      </div>

      {error ? <ErrorNotice className="mx-5 mt-4 sm:mx-6" message={error} /> : null}

      <div className="grid gap-4 px-5 py-4 sm:grid-cols-2 sm:px-6">
        <div>
          <p className="text-xs text-slate-500">Status usulan (otomatis)</p>
          <div className="mt-1">
            <StatusBadge tone={statusTone(statusUsulan)}>{normalizeStatus(statusUsulan)}</StatusBadge>
          </div>
        </div>
        {draft === null ? (
          <div>
            <p className="text-xs text-slate-500">Status akhir</p>
            <div className="mt-1">
              <StatusBadge tone={finalStatusTone(statusAkhir)}>{statusAkhir || "Belum dipilih"}</StatusBadge>
            </div>
            {allItemsDone ? null : (
              <p className="mt-1 text-xs text-slate-500">Terkunci. Semua barang harus Done dulu.</p>
            )}
          </div>
        ) : (
          <DrawerFormRow label="Status akhir" htmlFor="final-status">
            <Select value={draft || NONE} onValueChange={(v) => setDraft(v === NONE ? "" : v)} disabled={saving}>
              <SelectTrigger id="final-status" className="w-full">
                <SelectValue placeholder="Pilih status akhir" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Belum dipilih</SelectItem>
                {choices.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </DrawerFormRow>
        )}
      </div>
    </ContentCard>
  );
}
