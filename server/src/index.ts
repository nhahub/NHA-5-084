import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { initSocket } from './lib/socket.js';
import { prisma } from './lib/prisma.js';
import { initDb } from './db/bootstrap.js';

const app = createApp();
const server = http.createServer(app);

initSocket(server);

// تهيئة قاعدة البيانات (الجداول + بذر أولي idempotent) قبل بدء الاستقبال
await initDb();

// تنظيف الجلسات المنتهية صلاحيتها عند بدء التشغيل (لا تُحذف إلا عند التدوير عادة)
if (env.NODE_ENV === 'production') {
  prisma.session
    .deleteMany({ where: { expiresAt: { lt: new Date() } } })
    .then((r) => {
      if (r.count > 0) console.log(`🧹 تم تنظيف ${r.count} جلسة منتهية`);
    })
    .catch((e) => console.error('⚠️ فشل تنظيف الجلسات المنتهية:', e));
}

server.listen(env.PORT, () => {
  console.log(`🚀 API running on http://localhost:${env.PORT}`);
  console.log(`🔌 Socket.IO ready`);
});

// إيقاف آمن: يوقف استقبال الجلسات الجديدة، يكمل الطلبات الرائجة، ثم يغلق Socket و الاتصال بقاعدة البيانات
function shutdown(signal: string) {
  console.log(`\n🛑 استقبال إشارة ${signal} — إيقاف آمن...`);
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } finally {
      process.exit(0);
    }
  });
  // مهلة أمان: لو علقت طلبات (مثل معاملة ممتدة) نُغلق بالقوة بعد 10 ثوانٍ
  setTimeout(() => {
    console.error('⏱️ انتهت مهلة الإيقاف الآمن — إغلاق قسري');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));