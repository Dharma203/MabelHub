/** Satukan className tanpa pustaka: nilai falsy dibuang. */
export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}
