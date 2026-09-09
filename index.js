// نقطة الدخول لنشر Node.js على الاستضافة المشتركة (Hostinger Node) — تُشغَّل عبر `node index.js`.
// بدون Prisma ولا npm/npx في مسار التشغيل: كل شيء يُقرأ من الملفات المبنية (server/dist).
// الخادم يُستورد في نفس العملية (import) وليس subprocess حتى يرى مزوّد الاستضافة استدعاء app.listen()
// من عملية الدخول نفسها خلال ~3 ثوانٍ — وهو شرط Hostinger ("App did not call listen() within 3 seconds").
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = __dirname;
const serverDir = path.join(ROOT, 'server');
const clientDir = path.join(ROOT, 'client');

const log = (...args) => console.log('[boot]', ...args);
const exists = (p) => fs.existsSync(p);
const node = process.execPath;

// 1) التثبيت — فقط عند غياب node_modules (استضافة Hostinger تشغّل npm install بنفسها فهذا يُتجاوز)
if (
  !exists(path.join(serverDir, 'node_modules', 'mysql2')) ||
  !exists(path.join(clientDir, 'node_modules', 'vite'))
) {
  log('إعادة تثبيت الحزم (npm run install:all) ...');
  const r = spawnSync('npm', ['run', 'install:all'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

// 2) بناء الخادم فقط عند غياب dist/index.js (في النشر عبر الزيب أو البناء المسبق يُتجاوز)
if (!exists(path.join(serverDir, 'dist', 'index.js'))) {
  log('بناء الخادم (tsc) ...');
  const r = spawnSync(node, [
    path.join(serverDir, 'node_modules', 'typescript', 'bin', 'tsc'),
    '-p',
    path.join(serverDir, 'tsconfig.json'),
  ], { cwd: ROOT, stdio: 'inherit', env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

// 3) تشغيل الخادم داخل نفس العملية، مع استدعاء server.listen(...) من ملف الدخول نفسه —
//    فمزوّد الاستضافة (Hostinger) يتحقق من أن عملية الدخول تستدعي listen() خلال ~3 ثوانٍ
//    ولا يقبل حلولًا غير مباشرة (subprocess أو استيراد يؤدي إليه لاحقًا).
//    تهيئة قاعدة البيانات تجري في الخلفية فور بدء الاستماع (لا تحجب ظهور listen).
log('تشغيل الخادم (مدخل v3 — استماع مباشر) ...');
import(pathToFileURL(path.join(serverDir, 'dist', 'hostinger.js')).href)
  .then((m) => {
    const port = Number(process.env.PORT) || 4000;
    const server = m.createHttpServer();
    process.on('SIGINT', () => m.shutdown(server, 'SIGINT'));
    process.on('SIGTERM', () => m.shutdown(server, 'SIGTERM'));

    // بوابة الجاهزية: server.listen يُستدعى فورًا (شرط Hostinger: listen خلال ~3 ثوانٍ)،
    // لكن لا تُقبل أي اتصالات حتى تنتهي initDb — وإلا قد تصل طلبات أثناء إنشاء الجداول
    // فتفشل بخطأ "Table ... doesn't exist" لحظيًا. ندمّر الاتصالات قبل الجاهزية،
    // والعملاء (واجهة + socket.io) يعيدون المحاولة تلقائيًا بعد ثوانٍ.
    let dbReady = false;
    server.on('connection', (sock) => {
      if (!dbReady) sock.destroy();
    });

    server.listen(port, () => {
      console.log(`🚀 API running on http://localhost:${port}`);
      console.log('🔌 Socket.IO ready');
    });
    m.bootstrap()
      .then(() => {
        dbReady = true;
        console.log('🗄️  initDb تمت — الجداول والبذر جاهزان');
      })
      .catch((e) => {
        dbReady = true;
        console.error('[boot] initDb failure:', e?.message ?? e);
      });
  })
  .catch((err) => {
    console.error('[boot] فشل تحميل وحدة الخادم:', err);
    process.exit(1);
  });