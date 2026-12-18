/** Pembersih teks untuk PDF (font bawaan jsPDF). Dipisah dari quotation-pdf agar mudah diuji tanpa memuat jsPDF. */
/** Font bawaan PDF hanya mengenal Latin-1; simbol dari datasheet diganti padanan teksnya. */
const SYMBOLS: Record<string, string> = {
  "≤": "<=",
  "≥": ">=",
  "≠": "!=",
  "≈": "~",
  "→": "->",
  "←": "<-",
  "↔": "<->",
  "−": "-",
  "Ω": "Ohm",
  "μ": "µ",
  "π": "pi",
};

/** Karakter di luar set WinAnsi (yang dikenal font bawaan PDF); tanpa ini teks digambar berspasi lebar dan tidak bisa dibungkus. */
const OUTSIDE_WINANSI = /[^\u0000-\u00FF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]/g;

/** Padanan terdekat untuk karakter di luar WinAnsi, mis. ″ (inci) menjadi ". Yang tidak punya padanan dibuang. */
function toWinAnsi(char: string): string {
  if (char === "\u2033") return '"';
  if (char === "\u2032") return "'";
  return char.normalize("NFKD").replace(/[^\u0020-\u007E]/g, "");
}

export function pdfText(value: string): string {
  return stripInvisible(value)
    .replace(/[≤≥≠≈→←↔−Ωμπ]/g, (symbol) => SYMBOLS[symbol])
    .replace(OUTSIDE_WINANSI, toWinAnsi);
}

export function stripInvisible(value: string): string {
  return value.replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "");
}
