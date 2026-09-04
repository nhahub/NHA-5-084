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

// تنسيق موحد للأرقام: أرقام لاتينية مع فواصل الآلاف وعدد ثابت من الخانات العشرية
export function fmtNumber(n: number, maxFractionDigits = 2): string {
  if (n == null || Number.isNaN(n)) return '0'
  const rounded = Math.round((n + Math.abs(n) * 1e-12) * 10 ** maxFractionDigits) / 10 ** maxFractionDigits
  return rounded.toLocaleString('en-US', { maximumFractionDigits: maxFractionDigits })
}