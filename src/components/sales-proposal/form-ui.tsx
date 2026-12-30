"use client";

import Link from "next/link";
import { createContext, useContext } from "react";

import { ContentCard } from "@/components/metronic/content-card";
import { Drawer, DrawerFormRow, DrawerSection } from "@/components/metronic/drawer";
import { PageHeader } from "@/components/metronic/page-header";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";

/** Form usulan dipakai di portal lama (Metronic) dan portal QMS; kerangkanya mengikuti nilai ini. */
const FormUiContext = createContext<"legacy" | "qms">("legacy");
export const FormUiProvider = FormUiContext.Provider;
export const useQmsUi = () => useContext(FormUiContext) === "qms";

type Crumb = { label: string; href?: string };

export function FormHeader({
  title,
  description,
  backHref,
  breadcrumbs,
  actions,
}: {
  title: string;
  description?: string;
  backHref?: string;
  breadcrumbs?: Crumb[];
  actions?: React.ReactNode;
}) {
  if (!useQmsUi()) {
    return <PageHeader title={title} description={description} backHref={backHref} breadcrumbs={breadcrumbs} actions={actions} />;
  }
  return (
    <Panel
      kicker="SPH Mandiri"
      title={title}
      actions={
        <div style={{ display: "flex", gap: 8 }}>
          {actions}
          {backHref && <Link className="secondary-button" href={backHref} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Kembali</Link>}
        </div>
      }
    >
      {description && <div className="panel-body"><p className="section-note" style={{ margin: 0 }}>{description}</p></div>}
    </Panel>
  );
}

export function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  if (!useQmsUi()) return <DrawerSection title={title}>{children}</DrawerSection>;
  return (
    <Panel title={title}>
      <div className="panel-body">{children}</div>
    </Panel>
  );
}

export function FormRow({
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
  children: React.ReactNode;
}) {
  if (!useQmsUi()) {
    return <DrawerFormRow label={label} htmlFor={htmlFor} required={required} error={error}>{children}</DrawerFormRow>;
  }
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}{required ? <span style={{ color: "var(--red)" }}> *</span> : null}</label>
      {children}
      {error && <p id={`${htmlFor}-error`} role="alert" className="field-hint" style={{ color: "var(--red)" }}>{error}</p>}
    </div>
  );
}

/** `variant="outline"` = tombol sekunder; selainnya tombol utama. */
export function ActionButton({
  variant,
  children,
  ...props
}: { variant?: "outline" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  if (!useQmsUi()) return <Button variant={variant} {...props}>{children}</Button>;
  return (
    <button {...props} className={variant === "outline" ? "secondary-button" : "primary-button"}>
      {children}
    </button>
  );
}

/** Bilah total yang menempel di bawah layar. */
export function StickyBar({ children }: { children: React.ReactNode }) {
  if (!useQmsUi()) {
    return <ContentCard className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 p-4 shadow-lg">{children}</ContentCard>;
  }
  return (
    <section className="panel" style={{ position: "sticky", bottom: 16, zIndex: 10, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, padding: 16, boxShadow: "0 8px 24px rgba(15,43,79,.12)" }}>
      {children}
    </section>
  );
}

/** Keranjang: drawer di portal lama, modal lebar di QMS. `footer` berisi tombol aksi. */
export function CartDialog({
  title,
  description,
  onClose,
  footer,
  children,
}: {
  title: string;
  description: string;
  onClose: () => void;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!useQmsUi()) {
    return <Drawer title={title} description={description} className="sm:max-w-5xl" onClose={onClose} footer={footer}>{children}</Drawer>;
  }
  return (
    <Modal title={title} kicker={description} onClose={onClose} wide>
      <div className="cart-body">{children}</div>
      <div className="form-actions" style={{ padding: "16px 0 0", marginTop: 16 }}>{footer}</div>
    </Modal>
  );
}
