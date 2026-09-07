// نقطة الدخول لنشر Hostinger — يعمل عبر `node index.js` مباشرة.
// لا يعتمد على سكربتات npm أو npx (بيئة اللوحة قد تقتل subprocess النظام) —
// كل الخطوات تنفَّذ عبر node نفسه بمسارات مطلقة.
const { spawnSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const node = process.execPath;
const serverDir = path.join(ROOT, 'server');
const clientDir = path.join(ROOT, 'client');
const tscServer = path.join(serverDir, 'node_modules', 'typescript', 'bin', 'tsc');
const tscClient = path.join(clientDir, 'node_modules', 'typescript', 'bin', 'tsc');
const viteBin = path.join(clientDir, 'node_modules', 'vite', 'bin', 'vite.js');
const prismaBin = path.join(serverDir, 'node_modules', 'prisma', 'build', 'index.js');
const tsxBin = path.join(serverDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');

const log = (...args) => console.log('[boot]', ...args);

function run(file, args, cwd, opts = {}) {
  log('> node ' + path.basename(file) + ' ' + args.join(' '));
  const r = spawnSync(node, [file, ...args], {
    cwd,
    env: { ...process.env, ...(opts.env || {}) },
    stdio: 'inherit',
  });
  if (r.error) {
    console.error('[boot] تعذّر تشغيل العملية:', r.error.message);
    process.exit(1);
  }
  if (r.status !== 0) {
    console.error(`[boot] فشل: ${path.basename(file)} ${args.join(' ')} (رمز ${r.status})`);
    process.exit(r.status ?? 1);
  }
}

const exists = (p) => fs.existsSync(path.join(ROOT, p));

// 1) التبعيات — إن غابت node_modules نجرّب التثبيت عبر npm مباشرة (فقط كخطة بديلة)
if (!exists('server/node_modules') || !exists('client/node_modules')) {
  log('التبعيات غير موجودة — محاولة التثبيت...');
  const r = spawnSync('npm', ['run', 'install:all'], { cwd: ROOT, stdio: 'inherit', env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

// 2) البناء — يُنفَّذ فحسب إن لم تكن النواتج جاهزة (تُشحن الـ dist مبنية داخل الزيب)
if (!exists('server/dist/index.js') || !exists('client/dist/index.html')) {
  log('البناء لم يكتمل — يبدأ بناء الخادم ثم الواجهة...');
  run(tscServer, ['-p', path.join(serverDir, 'tsconfig.json')], ROOT);
  run(tscClient, ['-b'], clientDir);
  run(viteBin, ['build'], clientDir);
}

// 3) قاعدة البيانات — الجداول دائمًا (idempotent)، والبذر مرة واحدة فقط عند غياب الأدمن
run(prismaBin, ['migrate', 'deploy'], serverDir);
run(tsxBin, [path.join(serverDir, 'scripts', 'ensure-seed.ts')], serverDir);

// 4) تشغيل الخادم (cwd=server كي يُحمَّل server/.env محليًا، ومتغيرات اللوحة تكسب في الإنتاج)
log('تشغيل الخادم...');
const server = spawn(node, ['dist/index.js'], { cwd: serverDir, env: process.env, stdio: 'inherit' });
server.on('exit', (code) => {
  console.error(`[boot] خرج الخادم (رمز ${code})`);
  process.exit(code ?? 1);
});
['SIGINT', 'SIGTERM'].forEach((sig) => process.on(sig, () => server.kill(sig)));