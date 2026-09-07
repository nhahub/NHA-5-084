import 'dotenv/config';
import { existsSync } from 'node:fs';

export interface ParsedDb {
  user: string;
  pass: string;
  host: string;
  port: string;
  db: string;
}

export function parseDatabaseUrl(url: string): ParsedDb {
  const m = /^mysql:\/\/([^:]+):([^@]+)@([^:/]+)(?::(\d+))?\/([^?]+)/.exec(url);
  if (!m) throw new Error(`DATABASE_URL غير قابل للتحليل: ${url.slice(0, 30)}...`);
  return { user: m[1], pass: m[2], host: m[3], port: m[4] ?? '3306', db: m[5] };
}

export const TEST_DB_NAME = 'pos_gold_test';

/** اختبارات آمنة: نفس اعتمادات .env لكن قاعدة pos_gold_test فقط — لا مساس بالإنتاج */
export function testDatabaseUrl(): string {
  const prod = parseDatabaseUrl(process.env.DATABASE_URL ?? '');
  if (prod.db === TEST_DB_NAME) throw new Error('لا يمكن الاستهداف pos_gold_test من .env');
  const creds = `${encodeURIComponent(prod.user)}:${encodeURIComponent(prod.pass)}`;
  return `mysql://${creds}@${prod.host}:${prod.port}/${TEST_DB_NAME}?connection_limit=5&pool_timeout=15&connect_timeout=10`;
}

export function mysqlBin(): string {
  const env = process.env.MYSQL_BIN;
  if (env) return env;
  const defaults = [
    'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe',
    'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql',
  ];
  return defaults.find((p) => existsSync(p)) ?? 'mysql';
}