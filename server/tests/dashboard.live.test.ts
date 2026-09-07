import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, loginAs, prisma, seedAdmin, seedBranchWithCashier, shutdown } from './helpers.js';

describe('لوحة حيّة: بث أحداث البيع/المصروف لحظيًا عبر Socket.IO', () => {
  let ctx: Awaited<ReturnType<typeof boot>>;
  let cashier: string;
  let admin: string;
  let branchId: number;
  let socket: Socket | null = null;

  const keep = { branchId: [] as number[], userId: [] as number[] };

  beforeAll(async () => {
    ctx = await boot();
    await seedAdmin();
    admin = await loginAs(ctx.api, '01000000000', 'Admin@123');
    const s = await seedBranchWithCashier('ت-لوحة-حية');
    branchId = s.branchId;
    keep.branchId.push(branchId);
    keep.userId.push(s.cashierId);
    cashier = await loginAs(ctx.api, `01${String(branchId).padStart(9, '0')}`, 'Cashier@1');
    await prisma.silverStock.create({ data: { branchId, type: 'MEN', currentGrams: 1000, minStockGrams: 0 } });
  });

  afterAll(async () => {
    socket?.disconnect();
    await prisma.user.deleteMany({ where: { id: { in: keep.userId } } });
    await prisma.branch.deleteMany({ where: { id: { in: keep.branchId } } });
    await shutdown(ctx.server);
  });

  it('استقبال sale:created و expense:created فور حدوثهما (بثّ مباشر)', async () => {
    socket = io(ctx.baseUrl, {
      transports: ['websocket'],
      auth: (cb) => cb({ token: admin }),
    });
    const events: Array<{ event: string; payload: unknown }> = [];
    socket.on('sale:created', (payload) => events.push({ event: 'sale:created', payload }));
    socket.on('expense:created', (payload) => events.push({ event: 'expense:created', payload }));

    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('socket connect timeout')), 5000);
      socket!.on('connect', () => {
        clearTimeout(t);
        resolve();
      });
    });

    try {
      const saleRes = await ctx.api
        .post(`/api/branches/${branchId}/sales`)
        .set('Authorization', `Bearer ${cashier}`)
        .send({
          items: [{ itemName: 'بث حي', itemType: 'MEN', weightGrams: 50, unitPrice: 50, quantity: 1 }],
          payments: [{ paymentMethod: 'CASH', amount: 50 }],
        })
        .expect(201);

      await ctx.api
        .post(`/api/branches/${branchId}/expenses`)
        .set('Authorization', `Bearer ${cashier}`)
        .send({ category: 'OTHER', amount: 25, note: 'بث حي' })
        .expect(201);

      const deadline = Date.now() + 3000;
      while (events.length < 2 && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 50));
      }

      const saleEvt = events.find((e) => e.event === 'sale:created');
      expect(saleEvt).toBeTruthy();
      const salePayload = saleEvt!.payload as { branchId: number; sale: { id: number; total: number } };
      expect(salePayload.branchId).toBe(branchId);
      expect(salePayload.sale.id).toBe(saleRes.body.sale.id);
      expect(salePayload.sale.total).toBe(50);

      const expenseEvt = events.find((e) => e.event === 'expense:created');
      expect(expenseEvt).toBeTruthy();
      const expensePayload = expenseEvt!.payload as { branchId: number; expense: { amount: number } };
      expect(expensePayload.branchId).toBe(branchId);
      expect(expensePayload.expense.amount).toBe(25);
    } finally {
      socket.disconnect();
    }
  });
});