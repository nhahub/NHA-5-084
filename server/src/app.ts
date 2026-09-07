import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { spawn } from 'node:child_process';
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

// يبني الواجهة (vite build) في الخلفية — يُستدعى فقط عند تفعيل CLIENT_DIST مع غياب dist جاهز.
function buildClientBackground(serverRoot: string) {
  try {
    const clientDir = [path.resolve(serverRoot, '../client'), path.resolve(serverRoot, 'client')].find(
      (c) =>
        fs.existsSync(path.join(c, 'package.json')) &&
        fs.existsSync(path.join(c, 'node_modules', 'vite', 'bin', 'vite.js')),
    );
    if (!clientDir) {
      console.warn('⚠️ مجلد client الكامل (مع vite) غير موجود — لا يمكن بناء الواجهة في الخلفية');
      return;
    }
    const viteBin = path.join(clientDir, 'node_modules', 'vite', 'bin', 'vite.js');
    const child = spawn(process.execPath, [viteBin, 'build'], {
      cwd: clientDir,
      stdio: 'inherit',
      env: process.env,
    });
    child.on('error', (e) => console.error('⚠️ فشل تشغيل بناء الواجهة:', e.message));
    child.on('exit', (code) =>
      console.log(code === 0 ? '✅ اكتمل بناء الواجهة في الخلفية' : `⚠️ فشل بناء الواجهة (رمز ${code})`),
    );
  } catch (e: any) {
    console.error('⚠️ خطأ أثناء جدولة بناء الواجهة:', e?.message);
  }
}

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
  // يُفعَّل فقط عند تعريف CLIENT_DIST. يبحث عن index.html في عدة مواقع محتملة (حسب طريقة
  // فكّ الحزمة على الاستضافة)، وإن لم تكن الواجهة مبنية بعد (نشر من git مثلًا) يجري البناء
  // في الخلفية دون أن يمنع بدء الاستماع — ويبدأ بتقديمها فور اكتمال البناء.
  if (env.CLIENT_DIST) {
    const here = path.dirname(fileURLToPath(import.meta.url)); // …/server/dist أثناء التشغيل
    const serverRoot = path.resolve(here, '..'); // …/server
    const candidates = [
      path.isAbsolute(env.CLIENT_DIST)
        ? env.CLIENT_DIST
        : path.resolve(serverRoot, env.CLIENT_DIST),
      path.resolve(serverRoot, '../client/dist'), // الحزمة القياسية: <app>/client/dist
      path.resolve(serverRoot, 'client/dist'), // توسّط مختلف للفك: <app>/server/client/dist
      path.resolve(serverRoot, '../../client/dist'),
    ];
    let dist: string | null = null;
    for (const c of candidates) {
      if (fs.existsSync(path.join(c, 'index.html'))) {
        dist = c;
        break;
      }
    }
    if (dist) {
      console.log(`📦 تقديم الواجهة من ${dist}`);
    } else {
      console.warn(
        `⚠️ CLIENT_DIST مضمون لكن لا توجد واجهة مبنية (بحث في: ${candidates.join(' | ')}) — سيُبنى في الخلفية`,
      );
      buildClientBackground(serverRoot);
    }

    // وسيط شرطي: يمرّر الطلبات حتى تتوفر الواجهة، ثم يقدّمها static فور اكتمال البناء.
    app.use((req, res, next) => {
      if (!dist) return next();
      return express.static(dist)(req, res, next);
    });
    app.get(/^\/(?!api|socket\.io).*/, (_req, res) => {
      if (!dist) return res.status(404).send('UI is not built yet');
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}