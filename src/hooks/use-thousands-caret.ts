import { useLayoutEffect, useRef, useState, type ChangeEvent } from 'react'

/**
 * Input angka berpemisah ribuan yang caret-nya tetap di tempat saat angka diubah dari tengah.
 * Tanpa ini, teks yang diformat ulang membuat browser memindahkan caret ke akhir.
 * `display` adalah teks yang sedang tampil di input; `onChange` menerima angka (atau "").
 */
export function useThousandsCaret<T extends HTMLInputElement>(display: string, onChange: (value: number | '') => void) {
  const ref = useRef<T>(null)
  const digitsBeforeCaret = useRef<number | null>(null)
  const [, rerender] = useState(0)

  // Tanpa deps: setelah tiap render, pulihkan caret bila perubahan datang dari ketikan.
  useLayoutEffect(() => {
    const el = ref.current
    const wanted = digitsBeforeCaret.current
    if (!el || wanted === null) return
    digitsBeforeCaret.current = null
    if (document.activeElement !== el) return
    let pos = 0
    let seen = 0
    while (pos < display.length && seen < wanted) {
      if (/\d/.test(display[pos])) seen++
      pos++
    }
    el.setSelectionRange(pos, pos)
  })

  return {
    ref,
    onChange(e: ChangeEvent<T>) {
      const text = e.target.value
      const caret = e.target.selectionStart ?? text.length
      const digits = text.replace(/\D/g, '')
      const leadingZeros = digits.length - String(Number(digits)).length
      digitsBeforeCaret.current = Math.max(0, text.slice(0, caret).replace(/\D/g, '').length - Math.max(0, leadingZeros))
      onChange(digits === '' ? '' : Number(digits))
      // Hapus tanda "." tidak mengubah angka; paksa render agar teks dan caret dipulihkan.
      rerender((n) => n + 1)
    },
  }
}
