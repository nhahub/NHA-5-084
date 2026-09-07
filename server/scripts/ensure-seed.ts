import { PrismaClient } from '@prisma/client';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const prisma = new PrismaClient();
const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  const adminCount = await prisma.user.count({ where: { role: 'ADMIN' } });
  if (adminCount > 0) {
    console.log('✅ يوجد أدمن — تخطي البذر');
    return;
  }
  console.log('🌱 لا يوجد أدمن — بدء بذر قاعدة البيانات...');
  const r = spawnSync(
    process.execPath,
    [path.join(SERVER_DIR, 'node_modules', 'prisma', 'build', 'index.js'), 'db', 'seed'],
    {
      cwd: SERVER_DIR,
      env: process.env,
      stdio: 'inherit',
    },
  );
  if (r.status !== 0) {
    console.error('❌ فشل البذر');
    process.exit(r.status ?? 1);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });