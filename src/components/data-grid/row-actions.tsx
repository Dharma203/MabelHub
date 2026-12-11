"use client";

import { EllipsisVertical, Eye, Pencil, Trash2 } from "lucide-react";
import { DropdownMenu } from "radix-ui";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ITEM =
  "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-slate-700 outline-none select-none data-[highlighted]:bg-slate-100";

/** Menu aksi baris baku untuk halaman CRUD: Lihat, Ubah, Hapus. */
export function RowActions({
  label,
  onView,
  onEdit,
  onDelete,
}: {
  /** Nama baris, untuk pembaca layar. */
  label: string;
  onView: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={`Aksi ${label}`} className="size-7 text-slate-500">
          <EllipsisVertical className="size-4" aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 w-36 rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
        >
          <DropdownMenu.Item className={ITEM} onSelect={onView}>
            <Eye className="size-3.5 text-slate-500" aria-hidden />
            Lihat
          </DropdownMenu.Item>
          <DropdownMenu.Item className={ITEM} onSelect={onEdit}>
            <Pencil className="size-3.5 text-slate-500" aria-hidden />
            Ubah
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={cn(ITEM, "text-red-600 data-[highlighted]:bg-red-50")}
            onSelect={onDelete}
          >
            <Trash2 className="size-3.5" aria-hidden />
            Hapus
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
