"use client";

import { useState, type CSSProperties, type ReactNode } from "react";

import { GRID_HEAD_TEXT, ResizableHead } from "@/components/ui/resizable-head";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const SKELETON_ROWS = 6;
const FILLER = "hidden h-auto p-0 md:table-cell";

export type DataGridSort<Key extends string> = { key: Key; dir: "asc" | "desc" };

export type DataGridColumn<Row, Key extends string = string> = {
  id: string;
  title: string;
  /** Lebar awal (px). */
  width: number;
  /** Tanpa `sortKey` kolom tidak bisa diurutkan. */
  sortKey?: Key;
  align?: "left" | "right";
  hideOnMobile?: boolean;
  /** Mengganti lebar `<col>`, mis. "w-auto md:w-(--col-w)" untuk kolom lentur di ponsel. */
  colClassName?: string;
  cellClassName?: string;
  cell: (row: Row) => ReactNode;
};

type DataGridProps<Row, Key extends string> = {
  columns: DataGridColumn<Row, Key>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  sort: DataGridSort<Key>;
  onSortChange: (sort: DataGridSort<Key>) => void;
  /** Kerangka muat hanya tampil selama belum ada baris. */
  loading: boolean;
  /** Isi tabel saat tidak ada baris. */
  empty: ReactNode;
  rowAction: {
    cell: (row: Row) => ReactNode;
    width: number;
    /** Judul kolom; tanpa ini header kosong berlabel "Aksi". */
    title?: string;
  };
};

/**
 * Tabel data baku: header bisa diurutkan (di server, lewat `onSortChange`) dan
 * diubah lebarnya, kolom aksi di kanan, serta state muat dan kosong.
 */
export function DataGrid<Row, Key extends string>({
  columns,
  rows,
  rowKey,
  sort,
  onSortChange,
  loading,
  empty,
  rowAction,
}: DataGridProps<Row, Key>) {
  const [widths, setWidths] = useState<Record<string, number>>({});
  const widthOf = (col: DataGridColumn<Row, Key>) => widths[col.id] ?? col.width;

  const totalWidth = columns.reduce((sum, col) => sum + widthOf(col), rowAction.width);
  const collapsesOnMobile = columns.some((col) => col.hideOnMobile);
  const hidden = (col: DataGridColumn<Row, Key>) => col.hideOnMobile && "hidden md:table-cell";
  const alignment = (col: DataGridColumn<Row, Key>) => col.align === "right" && "text-right";

  return (
    <Table
      className={cn("table-fixed border-collapse text-xs", collapsesOnMobile ? "md:min-w-(--grid-w)" : "min-w-(--grid-w)")}
      style={{ "--grid-w": `${totalWidth}px` } as CSSProperties}
    >
      <colgroup>
        {columns.map((col) => (
          <col
            key={col.id}
            style={{ "--col-w": `${widthOf(col)}px` } as CSSProperties}
            className={cn("w-(--col-w)", col.hideOnMobile && "hidden md:table-column", col.colClassName)}
          />
        ))}
        <col style={{ "--col-w": `${rowAction.width}px` } as CSSProperties} className="w-(--col-w)" />
        {/* Pengisi tanpa lebar: menampung sisa ruang supaya semua kolom tetap rapat. */}
        <col className="hidden md:table-column" />
      </colgroup>

      <TableHeader>
        <TableRow className="border-b border-slate-200 bg-slate-50/80 hover:bg-slate-50/80">
          {columns.map((col) => (
            <ResizableHead
              key={col.id}
              title={col.title}
              align={col.align}
              width={widthOf(col)}
              defaultWidth={col.width}
              onResize={(width) => setWidths((w) => ({ ...w, [col.id]: width }))}
              sortDir={col.sortKey === sort.key ? sort.dir : null}
              onSort={col.sortKey ? (dir) => onSortChange({ key: col.sortKey as Key, dir }) : undefined}
              className={cn(hidden(col))}
            />
          ))}
          <TableHead
            scope="col"
            aria-label={rowAction.title ? undefined : "Aksi"}
            className={cn("h-8 px-3 text-right", GRID_HEAD_TEXT)}
          >
            {rowAction.title}
          </TableHead>
          <TableHead aria-hidden className={FILLER} />
        </TableRow>
      </TableHeader>

      <TableBody className="divide-y divide-slate-100">
        {loading && rows.length === 0 ? (
          Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <TableRow key={i} aria-hidden className="animate-pulse hover:bg-transparent">
              {columns.map((col) => (
                <TableCell key={col.id} className={cn("px-3 py-2", hidden(col))}>
                  <div className="h-3 w-3/4 rounded bg-slate-100" />
                </TableCell>
              ))}
              <TableCell className="px-3 py-2">
                <div className="ms-auto h-3 w-8 rounded bg-slate-100" />
              </TableCell>
              <TableCell className={FILLER} />
            </TableRow>
          ))
        ) : rows.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={columns.length + 2} className="p-0">
              {empty}
            </TableCell>
          </TableRow>
        ) : (
          rows.map((row) => (
            <TableRow key={rowKey(row)} className="hover:bg-slate-50/80">
              {columns.map((col) => (
                <TableCell
                  key={col.id}
                  className={cn("overflow-hidden px-3 py-1.5", alignment(col), hidden(col), col.cellClassName)}
                >
                  {col.cell(row)}
                </TableCell>
              ))}
              <TableCell className="px-3 py-1.5 text-right whitespace-nowrap">{rowAction.cell(row)}</TableCell>
              <TableCell aria-hidden className={FILLER} />
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}
