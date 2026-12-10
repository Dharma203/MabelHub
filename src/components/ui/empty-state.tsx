import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";

import { cn } from "@/lib/utils";

type EmptyStateProps = {
  title: string;
  description?: string;
  /** Ikon dari lucide; default `Inbox` untuk daftar kosong. */
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
};

/**
 * Satu tampilan untuk "tidak ada data", dipakai di tabel, detail, dan panel
 * mana pun. Menyebut sebab dan langkah berikutnya lewat `description`/`action`.
 */
export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn("flex flex-col items-center gap-2 px-4 py-12 text-center", className)}
    >
      <Icon className="h-7 w-7 text-slate-300" aria-hidden />
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      {description ? (
        <p className="max-w-sm text-xs leading-relaxed text-slate-500">{description}</p>
      ) : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
