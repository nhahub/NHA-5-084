import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { isAllowedOrigin } from './config/origins.js';
import { prisma } from './lib/prisma.js';
import routes from './routes.js';
import { errorHandler, notFound } from './middleware/error.js';

// Generic per-IP throttle over the whole API to blunt brute force / abuse.
// Login already has its own stricter limiter; socket.io handshakes bypass
// this (different path) so live updates are unaffected.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // الإنتاج 600/IP افتراضيًا؛ RATE_LIMIT_MAX يتجاوز ذلك عند الحاجة (اختبارات تحميل أو نشر مكثف)
  limit: env.RATE_LIMIT_MAX ?? (env.NODE_ENV === 'production' ? 600 : 5000),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'عدد كبير من المحاولات — حاول لاحقًا' },
});

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, isAllowedOrigin(origin)),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  // Health خارج حدود المعدل — لا يقف عند تردد مسح المراقبة
  app.get('/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', db: 'up', time: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'error', db: 'down', time: new Date().toISOString() });
    }
  });

  app.use('/api', apiLimiter, routes);

  // في الإنتاج: Express يقدّم الواجهة المبنية (client/dist) بدل الحاجة لخادم static منفصل.
  // يُفعَّل فقط عند تعريف CLIENT_DIST ووجود index.html — والأجزاء /api و /socket.io تبقى للـ API.
  if (env.CLIENT_DIST) {
    // المسار يُحسب نسبيًا من مجلد server/ (وليس من CWD) لضمان الصحة مهما كان مجلد العمل
    const here = path.dirname(fileURLToPath(import.meta.url)); // …/server/dist أثناء التشغيل
    const serverRoot = path.resolve(here, '..'); // …/server
    const dist = path.isAbsolute(env.CLIENT_DIST) ? env.CLIENT_DIST : path.resolve(serverRoot, env.CLIENT_DIST);
    const indexHtml = path.join(dist, 'index.html');
    if (fs.existsSync(indexHtml)) {
      app.use(express.static(dist));
      app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(indexHtml));
    } else {
      console.warn(`⚠️ CLIENT_DIST مضمون لكن ${indexHtml} غير موجود — تجاهل خدمة الواجهة`);
    }
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}