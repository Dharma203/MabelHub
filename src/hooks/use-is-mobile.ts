import { useSyncExternalStore } from "react";

/** Di bawah lebar ini grid produk menjadi 2 kartu per baris. */
const MOBILE_QUERY = "(max-width: 719px)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia?.(MOBILE_QUERY);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}
const matches = () => window.matchMedia?.(MOBILE_QUERY).matches ?? false;

export const useIsMobile = () => useSyncExternalStore(subscribe, matches, () => false);
