/** Guard kanonik untuk data JSON dari luar: objek biasa, bukan array/null. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
