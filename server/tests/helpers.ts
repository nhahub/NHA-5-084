import http from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { initSocket } from '../src/lib/socket.js';
import { prisma } from '../src/lib/prisma.js';

export type Api = ReturnType<typeof request>;

/** يوصل بشبكة تطبيق فعلية — منفذ ثابت للاختبارات، عابر حين تساوي 0 */
export async function boot(port = 0): Promise<{ api: Api; baseUrl: string; server: import('node:http').Server }> {
  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  const { port: actualPort } = server.address() as AddressInfo;
  return { api: request(`http://127.0.0.1:${actualPort}`), baseUrl: `http://127.0.0.1:${actualPort}`, server };
}

export async function shutdown(server: import('node:http').Server): Promise<void> {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
}

export async function loginAs(api: Api, phone: string, password: string): Promise<string> {
  const res = await api.post('/api/auth/login').send({ phone, password }).expect(200);
  return res.body.accessToken as string;
}

/** حساب أدمن واحد في القاعدة منها كل المزامنات — يُستبدل إن وُجد (upsert بالهاتف) */
export async function seedAdmin(phone = '01000000000', password = 'Admin@123'): Promise<void> {
  const passwordHash = await bcrypt.hash(password, 4);
  await prisma.user.upsert({
    where: { phone },
    update: { passwordHash, name: 'أدمن الاختبارات', role: 'ADMIN', isActive: true },
    create: { phone, passwordHash, name: 'أدمن الاختبارات', role: 'ADMIN', isActive: true },
  });
}

/** كاشير على فرع محدّد + الفرع نفسه ورصيد فضة افتراضي — fixtures معزولة لكل اختبار */
export async function seedBranchWithCashier(branchName: string): Promise<{ branchId: number; cashierId: number }> {
  const branch = await prisma.branch.create({ data: { name: branchName, address: 'test' } });
  const cashier = await prisma.user.create({
    data: {
      name: `كاشير ${branchName}`,
      phone: `01${String(branch.id).padStart(9, '0')}`,
      passwordHash: await bcrypt.hash('Cashier@1', 4),
      role: 'CASHIER',
      isActive: true,
      branchId: branch.id,
    },
  });
  return { branchId: branch.id, cashierId: cashier.id };
}

export { prisma };