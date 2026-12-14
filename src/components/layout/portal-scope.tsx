import "./portal-base.css";
import "./portal-extra.css";

/**
 * Pembungkus gaya portal. Komponen portal di `@/components/ui` (panel, data-table, modal, tabs, dst.) bergantung pada kelas `.qms`,
 * jadi halaman di modul mana pun harus dibungkus ini (shell portal sudah melakukannya sendiri).
 */
export function PortalScope({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={className ? `qms ${className}` : "qms"}>{children}</div>;
}
