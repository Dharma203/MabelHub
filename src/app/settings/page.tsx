"use client";

import { hasSuperView } from "@/lib/roles";
import { useCallback, useEffect, useState } from "react";
import { Loader2, Send, ShieldAlert } from "lucide-react";
import { Switch } from "radix-ui";

import { ContentCard } from "@/components/metronic/content-card";
import { PageHeader } from "@/components/metronic/page-header";
import { useSession } from "@/components/session/SessionProvider";
import { Toast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";

type EmailSettings = { enabled: boolean; configured: boolean; sender: string };

async function callApi<T>(method: "GET" | "PUT" | "POST", body?: unknown): Promise<T> {
  const res = await fetch("/api/settings/email", {
    method,
    cache: "no-store",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? "Permintaan gagal");
  return json.data;
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Permintaan gagal");

export default function SettingsPage() {
  const { user, loading: sessionLoading } = useSession();
  const allowed = hasSuperView(user?.role);

  const [settings, setSettings] = useState<EmailSettings | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"toggle" | "test" | null>(null);
  const [toast, setToast] = useState("");

  const load = useCallback(() => {
    callApi<EmailSettings>("GET")
      .then((data) => {
        setSettings(data);
        setLoadError("");
      })
      .catch((e: unknown) => setLoadError(messageOf(e)));
  }, []);

  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  async function toggle(enabled: boolean) {
    setBusy("toggle");
    setError("");
    try {
      await callApi("PUT", { enabled });
      setSettings((s) => (s ? { ...s, enabled } : s));
      setToast(enabled ? "Email otomatis diaktifkan" : "Email otomatis dinonaktifkan");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  async function sendTest() {
    setBusy("test");
    setError("");
    try {
      const { to } = await callApi<{ to: string }>("POST");
      setToast(`Email tes terkirim ke ${to}`);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  if (sessionLoading) return null;
  if (!allowed) {
    return <EmptyState icon={ShieldAlert} title="Tidak punya akses" description="Halaman ini hanya untuk Superadmin." />;
  }

  return (
    <div className="min-h-screen bg-blue-50">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6">
        <PageHeader title="Settings" description="Pengaturan aplikasi." />

        {error ? <ErrorNotice message={error} /> : null}

        {loadError ? (
          <ErrorNotice message={loadError} onRetry={load} />
        ) : !settings ? (
          <div className="flex justify-center py-16">
            <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Memuat pengaturan" />
          </div>
        ) : (
          <ContentCard className="flex flex-col gap-4 p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <label htmlFor="setting-eproc-email" className="text-sm font-semibold text-slate-900">
                  Kirim email otomatis
                </label>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Saat ada request e-procurement baru, Admin Specialist kategori terkait menerima email.
                </p>
              </div>
              <Switch.Root
                id="setting-eproc-email"
                checked={settings.enabled}
                disabled={busy !== null || (!settings.configured && !settings.enabled)}
                onCheckedChange={(checked) => void toggle(checked)}
                className="inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-slate-300 p-0.5 transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary"
              >
                <Switch.Thumb className="block size-4 rounded-full bg-white shadow-xs transition-transform data-[state=checked]:translate-x-4" />
              </Switch.Root>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-sm text-muted-foreground">
                {settings.configured
                  ? `Dikirim dari ${settings.sender}`
                  : "SMTP belum dikonfigurasi di server. Isi SMTP_HOST, SMTP_USER, dan SMTP_PASS lalu restart aplikasi."}
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={!settings.configured || busy !== null}
                onClick={() => void sendTest()}
              >
                {busy === "test" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Send className="size-4" aria-hidden />
                )}
                Kirim email tes
              </Button>
            </div>
          </ContentCard>
        )}
      </div>
      {toast ? <Toast key={toast} message={toast} onDone={() => setToast("")} /> : null}
    </div>
  );
}
