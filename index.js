// نقطة الدخول لنشر Hostinger (يعمل عبر `node index.js` مباشرة)
// يتولى بنفسه: التثبيت لو غابت التبعيات، البناء، الميجرشن، بذر الأدمن مرة واحدة، ثم تشغيل الخادم.
const { spawnSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const log = (...args) => console.log('[boot]', ...args);

function run(cmd, args, opts = {}) {
  log('>', cmd, args.join(' '));
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd || ROOT,
    env: { ...process.env, ...(opts.env || {}) },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) {
    console.error(`[boot] فشل: ${cmd} ${args.join(' ')} (رمز ${r.status})`);
    process.exit(r.status ?? 1);
  }
}

const exists = (p) => fs.existsSync(path.join(ROOT, p));

// 1) التبعيات — لو غابت node_modules أو أدوات البناء، نثبّتها (مع dev للبناء والبذر)
if (!exists('server/node_modules') || !exists('client/node_modules')) {
  run('npm', ['run', 'install:all']);
}
if (!exists('server/dist/index.js') || !exists('client/dist/index.html')) {
  run('npm', ['run', 'build']);
}

// 2) قاعدة البيانات — الجداول دائمًا (idempotent)، والبذر مرة واحدة فقط عند غياب الأدمن
run('npm', ['run', 'db:deploy']);
run('npm', ['run', 'db:ensure']);

// 3) تشغيل الخادم (cwd=server كي يُحمَّل server/.env محليًا، ومتغيرات اللوحة تكسب في الإنتاج)
log('تشغيل الخادم...');
const server = spawn(process.execPath, ['dist/index.js'], {
  cwd: path.join(ROOT, 'server'),
  env: process.env,
  stdio: 'inherit',
});
server.on('exit', (code) => {
  console.error(`[boot] خرج الخادم (رمز ${code})`);
  process.exit(code ?? 1);
});
['SIGINT', 'SIGTERM'].forEach((sig) => process.on(sig, () => server.kill(sig)));