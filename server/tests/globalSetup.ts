import { execFileSync } from 'node:child_process';
import { mysqlBin, parseDatabaseUrl, TEST_DB_NAME, testDatabaseUrl } from './testDb.js';

/** جارٍ يوضع مرة واحدة قبل جلسة الاختبار: إنشاء قاعدة pos_gold_test الفارغة + الترحيلات */
export default function globalSetup() {
  const url = testDatabaseUrl();
  const { host, port, user, pass } = parseDatabaseUrl(url);

  execFileSync(mysqlBin(), ['--protocol=TCP', '-h', host, '-P', port, '-u', user, '-e',
    `CREATE DATABASE IF NOT EXISTS ${TEST_DB_NAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`],
  { env: { ...process.env, MYSQL_PWD: pass }, stdio: 'pipe' });

  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url },
    shell: true,
    stdio: 'pipe',
  });
}