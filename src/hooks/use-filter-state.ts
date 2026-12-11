"use client";

import { useState } from "react";

import { countActiveFilters, sameFilters, type FilterValues } from "@/lib/filter-state";

/**
 * Draft = yang sedang diisi; applied = yang dipakai request (hanya berubah lewat
 * apply/reset). `empty` harus konstanta di luar komponen. `onChange` dipanggil
 * setiap applied berubah, mis. untuk kembali ke halaman 1.
 */
export function useFilterState<T extends FilterValues & { q: string }>(empty: T, onChange?: () => void) {
  const [draft, setDraft] = useState<T>(empty);
  const [applied, setApplied] = useState<T>(empty);

  const setFilter = <K extends keyof T>(key: K, value: T[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const apply = () => {
    setApplied({ ...draft, q: draft.q.trim() });
    onChange?.();
  };

  const reset = () => {
    setDraft(empty);
    setApplied(empty);
    onChange?.();
  };

  return {
    draft,
    applied,
    setFilter,
    apply,
    reset,
    activeCount: countActiveFilters(applied),
    dirty: !sameFilters(draft, applied),
  };
}
