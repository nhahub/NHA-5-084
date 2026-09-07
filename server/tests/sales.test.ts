import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, loginAs, prisma, seedAdmin, seedBranchWithCashier, shutdown } from './helpers.js';

describe('بيعة: خصم مخزون ذرّي + دفعة + حركة', () => {
  let ctx: Awaited<ReturnType<typeof boot>>;
  let admin: string;
  let cashier: string;
  let branchId: number;
  let cashierId: number;

  const keep = { branchId: [] as number[], userId: [] as number[] };

  beforeAll(async () => {
    ctx = await boot();
    await seedAdmin();
    admin = await loginAs(ctx.api, '01000000000', 'Admin@123');
    const s = await seedBranchWithCashier('ت-بيعة');
    branchId = s.branchId;
    cashierId = s.cashierId;
    keep.branchId.push(branchId);
    keep.userId.push(cashierId);
    cashier = await loginAs(ctx.api, `01${String(branchId).padStart(9, '0')}`, 'Cashier@1');
    await prisma.silverStock.create({ data: { branchId, type: 'MEN', currentGrams: 500, minStockGrams: 0 } });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: keep.userId } } });
    await prisma.branch.deleteMany({ where: { id: { in: keep.branchId } } });
    await shutdown(ctx.server);
  });

  it('بيع صنف رجالي يخصم المحيَّف ويحرر دفعة وحركة SALE', async () => {
    const res = await ctx.api
      .post(`/api/branches/${branchId}/sales`)
      .set('Authorization', `Bearer ${cashier}`)
      .send({
        items: [{ itemName: 'قطعة اختبار', itemType: 'MEN', weightGrams: 100, unitPrice: 50, quantity: 1 }],
        payments: [{ paymentMethod: 'CASH', amount: 50 }],
      })
      .expect(201);

    const saleId = res.body.sale.id;
    expect(res.body.sale.totalAmount).toBe(50);

    const stock = await prisma.silverStock.findUniqueOrThrow({ where: { branchId_type: { branchId, type: 'MEN' } } });
    expect(stock.currentGrams.toNumber()).toBe(400);

    const mov = await prisma.silverMovement.findFirstOrThrow({ where: { docType: 'SALE', docId: saleId } });
    expect(mov.type).toBe('MEN');
    expect(mov.reason).toBe('SALE');
    expect(mov.deltaGrams.toNumber()).toBe(-100);

    const payment = await prisma.payment.findFirstOrThrow({ where: { docType: 'SALE', saleId } });
    expect(payment.amount.toNumber()).toBe(50);
    expect(payment.method).toBe('CASH');
  });

  it('بيع متزامن زائد يفشل أحدهما (ضمانة الخصم الذرّي)', async () => {
    await prisma.silverStock.updateMany({
      where: { branchId, type: 'MEN' },
      data: { currentGrams: 100 },
    });

    const body = {
      items: [{ itemName: 'قطعة اختبار', itemType: 'MEN', weightGrams: 80, unitPrice: 50, quantity: 1 }],
      payments: [{ paymentMethod: 'CASH', amount: 50 }],
    };
    const [a, b] = await Promise.all([
      ctx.api.post(`/api/branches/${branchId}/sales`).set('Authorization', `Bearer ${cashier}`).send(body),
      ctx.api.post(`/api/branches/${branchId}/sales`).set('Authorization', `Bearer ${cashier}`).send(body),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 400]);

    const stock = await prisma.silverStock.findUniqueOrThrow({ where: { branchId_type: { branchId, type: 'MEN' } } });
    expect(stock.currentGrams.toNumber()).toBe(20);

    void admin;
  });
});