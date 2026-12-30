import type { LucideIcon } from "lucide-react";

type Props = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className"> & {
  /** Nama aksi: dibaca pembaca layar dan tampil saat kursor di atas ikon. */
  label: string;
  icon: LucideIcon;
};

/** Tombol aksi berupa ikon, untuk baris tabel yang sempit. Tautan memakai kelas `icon-action`. */
export function IconAction({ label, icon: Icon, type = "button", title = label, ...props }: Props) {
  return (
    <button {...props} type={type} className="icon-action" aria-label={label} title={title}>
      <Icon className="size-4" aria-hidden />
    </button>
  );
}
