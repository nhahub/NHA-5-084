import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES: z.string().default('15m'),
  JWT_REFRESH_EXPIRES: z.string().default('30d'),
  // قائمة يجوز الفصل بينها بفواصل (مثل origin للتطوير وأخرى للإنتاج)
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  // حد طلبات /api لكل IP (لرفعه مؤقتًا في الاختبارات أو النشر المكثف)
  RATE_LIMIT_MAX: z.coerce.number().optional(),
  // مسار مجلد الواجهة المبنية (client/dist) — عند تعريفه فقط يفعّل Express خدمة الواجهة + SPA fallback
  CLIENT_DIST: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;