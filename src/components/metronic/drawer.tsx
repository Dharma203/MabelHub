"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Panel samping kanan untuk lihat, tambah, dan ubah data. Selebar layar di
 * ponsel. Dropdown di dalamnya harus dirender di dalam panel (bukan portal ke
 * body), karena dialog modal memblokir klik di luar.
 */
export function Drawer({
  title,
  description,
  onClose,
  footer,
  children,
  className,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  /** Tombol aksi yang menempel di bawah panel. */
  footer?: ReactNode;
  children: ReactNode;
  /** Mis. `sm:max-w-5xl` untuk isi dua kolom. */
  className?: string;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-slate-950/45 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "fixed inset-y-0 right-0 z-[60] flex w-full flex-col bg-white shadow-2xl duration-200 outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-right sm:max-w-lg motion-reduce:animate-none",
            className,
          )}
        >
          <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-semibold tracking-tight text-slate-900">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-0.5 text-sm text-slate-500">{description}</Dialog.Description>
              ) : null}
            </div>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="icon" aria-label="Tutup" className="shrink-0 text-slate-500">
                <X className="size-4" aria-hidden />
              </Button>
            </Dialog.Close>
          </header>
          <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
          {footer ? (
            <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</footer>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Kelompok isi drawer bergaya kartu Metronic: judul berpita, lalu isi. */
export function DrawerSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card shadow-xs">
      <h3 className="border-b border-border px-4 py-2.5 text-sm font-semibold text-slate-900">{title}</h3>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

/** Baris detail label di kiri, nilai di kanan. Bungkus dengan `<dl>`. */
export function DrawerRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 border-b border-dashed border-border py-2.5 text-sm first:pt-0 last:border-0 last:pb-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium break-words text-slate-900">{children || "-"}</dd>
    </div>
  );
}

/** Label + kontrol form, dengan pesan error di bawah kontrol. */
export function DrawerFormRow({
  label,
  htmlFor,
  required,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-slate-900">
        {label}
        {required ? <span className="ml-0.5 text-red-600">*</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function DrawerField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm font-medium break-words text-slate-900">{children || "-"}</dd>
    </div>
  );
}
