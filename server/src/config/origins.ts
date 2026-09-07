import { env } from './env.js';

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  const exact = env.CLIENT_ORIGIN.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (exact.includes(origin)) return true;
  // تساهل التطوير فقط — يتوقف فورًا في الإنتاج (القائمة CLIENT_ORIGIN هي الحكم الوحيد)
  if (env.NODE_ENV !== 'production' && /^https?:\/\/[^/]+:5173$/.test(origin)) return true;
  return false;
}
