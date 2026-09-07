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

// 3) تشغيل الخادم في نفس العملية — يتولى بنفسه: initDb + إنشاء server + Socket.IO + app.listen.
//    (الواجهة إن لم تكن مبنية تُبنى في الخلفية داخل server/src/app.ts دون تعطيل الاستماع.)
log('تشغيل الخادم (نفس العملية) ...');
import(pathToFileURL(path.join(serverDir, 'dist', 'index.js')).href).catch((err) => {
  console.error('[boot] فشل تشغيل الخادم:', err);
  process.exit(1);
});