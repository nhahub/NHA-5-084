import http from 'node:http';
import { createApp } from './app.js';
import { initSocket } from './lib/socket.js';
import { initDb } from './db/bootstrap.js';
import { prisma } from './lib/prisma.js';
import { env } from './config/env.js';

export { createApp, initSocket, initDb, prisma, env };

// يجري البذر/إنشاء الجداول مع إعادة محاولة قصيرة (لا يقتل العملية عند فشل مؤقت)
export async function bootstrap() {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await initDb();
      if (env.NODE_ENV === 'production') {
        prisma.session
          .deleteMany({ where: { expiresAt: { lt: new Date() } } })
          .then((r) => {
            if (r.count > 0) console.log(`🧹 تم تنظيف ${r.count} جلسة منتهية`);
          })
          .catch((e) => console.error('⚠️ فشل تنظيف الجلسات المنتهية:', e));
      }
      return;
    } catch (e: any) {
      console.error(`⚠️ initDb فشل (محاولة ${attempt}/5):`, e?.message ?? e);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  console.error('⚠️ initDb فشل بعد 5 محاولات — الخادم يعمل لكن /api قد يعيد أخطاء إلى أن تنجح التهيئة');
}

export function createHttpServer() {
  const server = http.createServer(createApp());
  initSocket(server);
  return server;
}

// إيقاف آمن: ينتظر انتهاء الطلبات الرائجة ثم يغلق Socket.IO والاتصال بقاعدة البيانات
export function shutdown(server: http.Server, signal: string) {
  console.log(`\n🛑 استقبال إشارة ${signal} — إيقاف آمن...`);
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } finally {
      process.exit(0);
    }
  });
  setTimeout(() => {
    console.error('⏱️ انتهت مهلة الإيقاف الآمن — إغلاق قسري');
    process.exit(1);
  }, 10_000).unref();
}