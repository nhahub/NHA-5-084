import { z } from 'zod';

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export function normalizePhoneDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const a = ARABIC_DIGITS.indexOf(ch);
    const p = PERSIAN_DIGITS.indexOf(ch);
    out += a >= 0 ? String(a) : p >= 0 ? String(p) : ch;
  }
  return out;
}

export const phoneSchema = z
  .string()
  .transform(normalizePhoneDigits)
  .pipe(z.string().regex(/^\d{8,15}$/, 'رقم الهاتف يجب أن يكون أرقام فقط (8-15 رقم)'));