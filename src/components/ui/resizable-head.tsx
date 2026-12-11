"use client";

import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowDown, ArrowUp, Check, ChevronsUpDown, MoveHorizontal } from "lucide-react";
import { DropdownMenu } from "radix-ui";

import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Gaya teks header datagrid (2px di atas teks baris); dipakai juga oleh label filter. */
export const GRID_HEAD_TEXT = "text-sm font-normal tracking-normal normal-case text-slate-600";

const KEYBOARD_STEP = 16;

const MENU_ITEM =
  "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-slate-700 outline-none select-none data-[highlighted]:bg-slate-100 data-[highlighted]:text-slate-900";

type SortDir = "asc" | "desc";

type ResizableHeadProps = {
  title: string;
  width: number;
  defaultWidth: number;
  minWidth?: number;
  onResize: (width: number) => void;
  /** Arah urut kolom ini; null bila tabel diurutkan menurut kolom lain. */
  sortDir?: SortDir | null;
  /** Tanpa prop ini kolom tidak bisa diurutkan. */
  onSort?: (dir: SortDir) => void;
  align?: "left" | "right";
  className?: string;
};

/**
 * Header datagrid gaya Metronic: judul membuka menu urutan, tepi kanan bisa
 * digeser (atau panah kiri/kanan) untuk mengubah lebar. Lebar dipegang pemanggil
 * dan dipakai untuk `<col>` di colgroup, jadi seluruh kolom ikut bergeser.
 */
export function ResizableHead({
  title,
  width,
  defaultWidth,
  minWidth = 60,
  onResize,
  sortDir = null,
  onSort,
  align = "left",
  className,
}: ResizableHeadProps) {
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  const resize = (next: number) => onResize(Math.max(minWidth, next));

  const onPointerDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    drag.current = { startX: e.clientX, startWidth: width };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (!drag.current) return;
    resize(drag.current.startWidth + (e.clientX - drag.current.startX));
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLSpanElement>) => {
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    resize(width + (e.key === "ArrowRight" ? KEYBOARD_STEP : -KEYBOARD_STEP));
  };

  const SortIcon = sortDir === "asc" ? ArrowUp : sortDir === "desc" ? ArrowDown : ChevronsUpDown;

  return (
    <TableHead
      scope="col"
      aria-sort={onSort ? (sortDir === "asc" ? "ascending" : sortDir === "desc" ? "descending" : "none") : undefined}
      className={cn(
        "relative h-8 border-e border-slate-200 px-3 select-none",
        GRID_HEAD_TEXT,
        align === "right" && "text-right",
        className,
      )}
    >
      {onSort ? (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger
            className={cn(
              align === "right" ? "-me-2" : "-ms-2",
              "inline-flex h-6 max-w-full cursor-pointer items-center gap-1.5 rounded-md px-2 hover:bg-slate-200/60 hover:text-slate-900 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none data-[state=open]:bg-slate-200/60 data-[state=open]:text-slate-900",
              sortDir && "text-slate-900",
            )}
          >
            <span className="truncate">{title}</span>
            <SortIcon className={cn("size-3.5 shrink-0", sortDir ? "text-primary" : "text-slate-400")} aria-hidden />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="start"
              sideOffset={4}
              className="z-50 min-w-44 rounded-md border border-slate-200 bg-white p-1 shadow-md"
            >
              <DropdownMenu.Item className={MENU_ITEM} onSelect={() => onSort("asc")}>
                <ArrowUp className="size-3.5 text-slate-500" aria-hidden />
                Urutkan naik
                {sortDir === "asc" ? <Check className="ms-auto size-3.5 text-primary" aria-label="Aktif" /> : null}
              </DropdownMenu.Item>
              <DropdownMenu.Item className={MENU_ITEM} onSelect={() => onSort("desc")}>
                <ArrowDown className="size-3.5 text-slate-500" aria-hidden />
                Urutkan turun
                {sortDir === "desc" ? <Check className="ms-auto size-3.5 text-primary" aria-label="Aktif" /> : null}
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
              <DropdownMenu.Item className={MENU_ITEM} onSelect={() => onResize(defaultWidth)}>
                <MoveHorizontal className="size-3.5 text-slate-500" aria-hidden />
                Reset lebar kolom
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      ) : (
        <span className="block truncate">{title}</span>
      )}
      <span
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={`Ubah lebar kolom ${title}`}
        aria-valuenow={width}
        aria-valuemin={minWidth}
        title="Geser untuk ubah lebar, klik dua kali untuk reset"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        onDoubleClick={() => onResize(defaultWidth)}
        className="absolute inset-y-0 -right-px z-10 w-1.5 cursor-col-resize touch-none hover:bg-primary/40 focus-visible:bg-primary/60 focus-visible:outline-none active:bg-primary/60"
      />
    </TableHead>
  );
}
