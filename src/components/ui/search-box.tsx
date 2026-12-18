const SEARCH_ICON = "M10 2a8 8 0 1 0 4.9 14.3l5.4 5.4 1.4-1.4-5.4-5.4A8 8 0 0 0 10 2Zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z";

/** Kotak cari berikon. Tanpa `bare`, dibungkus `.table-tools` agar jaraknya pas di dalam panel. */
export function SearchBox({
  value,
  onChange,
  placeholder,
  label = "Cari",
  bare,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label?: string;
  bare?: boolean;
  autoFocus?: boolean;
}) {
  const box = (
    <label className="search-box">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={SEARCH_ICON} /></svg>
      <input aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} />
    </label>
  );
  return bare ? box : <div className="table-tools">{box}</div>;
}
