const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'

export function normalizeDigits(input: string): string {
  let out = ''
  for (const ch of input) {
    const a = ARABIC_DIGITS.indexOf(ch)
    const p = PERSIAN_DIGITS.indexOf(ch)
    out += a >= 0 ? String(a) : p >= 0 ? String(p) : ch
  }
  return out
}