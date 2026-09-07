import bcrypt from 'bcryptjs';
import request from 'supertest';
import { boot, prisma } from '../tests/helpers.js';

async function main() {
  const { baseUrl } = await boot(5656);
  const api = request(baseUrl);

  await prisma.auditLog.deleteMany({});

  const adminPhone = '01000000000';
  const hash = async (p: string) => bcrypt.hash(p, 4);
  await prisma.user.upsert({
    where: { phone: adminPhone },
    update: { passwordHash: await hash('Admin@123'), role: 'ADMIN', isActive: true },
    create: { phone: adminPhone, name: 'أدمن الحمل', passwordHash: await hash('Admin@123'), role: 'ADMIN', isActive: true },
  });

  const branch = await prisma.branch.upsert({
    where: { name: 'حمل-فرع' },
    update: {},
    create: { name: 'حمل-فرع', address: 'load' },
  });

  for (const type of ['MEN', 'WOMEN', 'SCRAP'] as const) {
    await prisma.silverStock.upsert({
      where: { branchId_type: { branchId: branch.id, type } },
      update: { currentGrams: 60000, minStockGrams: 0 },
      create: { branchId: branch.id, type, currentGrams: 60000, minStockGrams: 0 },
    });
  }

  await prisma.user.upsert({
    where: { phone: '01055550001' },
    update: { branchId: branch.id, name: 'كاشير الحمل', isActive: true },
    create: {
      phone: '01055550001',
      name: 'كاشير الحمل',
      passwordHash: await hash('Cashier@1'),
      role: 'CASHIER',
      branchId: branch.id,
    },
  });

  const supplier = await prisma.supplier.upsert({
    where: { phone: '01055550009' },
    update: {},
    create: { name: 'مورد الحمل', phone: '01055550009', branchId: branch.id },
  });

  await prisma.supplierInvoice.create({
    data: {
      supplierId: supplier.id,
      branchId: branch.id,
      items: { create: [{ silverType: 'MEN', weightGrams: 10000, pricePerGram: 10, price: 100000 }] },
      terms: { create: [{ method: 'EGP', amount: 100000 }] },
    },
  });

  const adminToken = await api
    .post('/api/auth/login')
    .send({ phone: adminPhone, password: 'Admin@123' })
    .expect(200)
    .then((r) => r.body.accessToken as string);
  const cashierToken = await api
    .post('/api/auth/login')
    .send({ phone: '01055550001', password: 'Cashier@1' })
    .expect(200)
    .then((r) => r.body.accessToken as string);

  console.log(
    JSON.stringify({
      baseUrl,
      branchId: branch.id,
      cashierPhone: '01055550001',
      cashierPassword: 'Cashier@1',
      adminToken,
      cashierToken,
    }),
  );

  // أبقِ الخادم حيًّا — يُقتل عند انتهاء القياس
  process.on('SIGTERM', () => process.exit(0));
  process.on('SIGINT', () => process.exit(0));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});