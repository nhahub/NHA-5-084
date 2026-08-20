import { env } from './env.js';

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  const exact = env.CLIENT_ORIGIN.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (exact.includes(origin)) return true;
  if (/^https?:\/\/[^/]+:5173$/.test(origin)) return true;
  return false;
}
