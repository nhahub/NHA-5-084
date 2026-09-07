import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, loginAs, prisma, seedAdmin, seedBranchWithCashier, shutdown } from './helpers.js';

describe('فاتورة مورد: متبقي + مقدم + سداد لاحق + قفل الدفع المتزامن', () => {
  let ctx: Awaited<ReturnType<typeof boot>>;
  let admin: string;
  let branchId: number;
  let supplierId: number;
  const keep = { branchId: [] as number[], userId: [] as number[] };

  beforeAll(async () => {
    ctx = await boot();
    await seedAdmin();
    admin = await loginAs(ctx.api, '01000000000', 'Admin@123');
    const s = await seedBranchWithCashier('ت-مورد');
    branchId = s.branchId;
    keep.branchId.push(branchId);
    keep.userId.push(s.cashierId);
    await prisma.silverStock.create({ data: { branchId, type: 'MEN', currentGrams: 0, minStockGrams: 0 } });

    const sup = await ctx.api
      .post('/api/suppliers')
      .set('Authorization', `Bearer ${admin}`)
      .send({ name: 'مورد اختبار التكامل', branchId })
      .expect(201);
    supplierId = sup.body.supplier.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: keep.userId } } });
    await prisma.branch.deleteMany({ where: { id: { in: keep.branchId } } });
    await shutdown(ctx.server);
  });

  function auth() {
    return { Authorization: `Bearer ${admin}` };
  }

  it('إنشاء فاتورة: استلام فضة + مقدم + متبقي جملة الاقساط', async () => {
    const res = await ctx.api
      .post(`/api/suppliers/${supplierId}/invoices`)
      .set(auth())
      .send({
        branchId,
        items: [{ silverType: 'MEN', weightGrams: 1000, pricePerGram: 10 }],
        terms: [{ method: 'EGP', amount: 10000 }],
        advance: { method: 'EGP', amount: 2000 },
      })
      .expect(201);

    const inv = res.body.invoice;
    expect(inv.advanceAmount).toBe(2000);
    expect(inv.remainingByMethod.EGP).toBe(8000);

    const stock = await prisma.silverStock.findUniqueOrThrow({ where: { branchId_type: { branchId, type: 'MEN' } } });
    expect(stock.currentGrams.toNumber()).toBe(1000);
    const mov = await prisma.silverMovement.findFirstOrThrow({
      where: { reason: 'SUPPLIER_INVOICE_IN', docId: inv.id },
    });
    expect(mov.type).toBe('MEN');
    expect(mov.deltaGrams.toNumber()).toBe(1000);

    return inv.id as number;
  });

  it('سداد لاحق يخفض المتبقي، ورفض تجاوز المتبقي', async () => {
    const created = await ctx.api
      .post(`/api/suppliers/${supplierId}/invoices`)
      .set(auth())
      .send({
        branchId,
        items: [{ silverType: 'MEN', weightGrams: 100, pricePerGram: 10 }],
        terms: [{ method: 'EGP', amount: 1000 }],
      })
      .expect(201);
    const invoiceId = created.body.invoice.id;
    expect(created.body.invoice.remainingByMethod.EGP).toBe(1000);

    const pay = await ctx.api
      .post(`/api/suppliers/invoices/${invoiceId}/payments`)
      .set(auth())
      .send({ payments: [{ method: 'EGP', amount: 600 }] })
      .expect(200);
    expect(pay.body.invoice.remainingByMethod.EGP).toBe(400);

    const after = await ctx.api
      .get(`/api/suppliers/invoices/${invoiceId}`)
      .set(auth())
      .expect(200);
    expect(after.body.invoice.remainingByMethod.EGP).toBe(400);

    await ctx.api
      .post(`/api/suppliers/invoices/${invoiceId}/payments`)
      .set(auth())
      .send({ payments: [{ method: 'EGP', amount: 500 }] })
      .expect(400);
  });

  it('حذف الفاتورة يعكس أثرها على أرصدة الفضة ويحذف حركاتها', async () => {
    const before = await prisma.silverStock.findUniqueOrThrow({
      where: { branchId_type: { branchId, type: 'MEN' } },
    });
    const beforeGrams = before.currentGrams.toNumber();

    const created = await ctx.api
      .post(`/api/suppliers/${supplierId}/invoices`)
      .set(auth())
      .send({
        branchId,
        items: [{ silverType: 'MEN', weightGrams: 200, pricePerGram: 10 }],
        terms: [
          { method: 'EGP', amount: 2000 },
          { method: 'SILVER', amount: 20 },
        ],
        advance: { method: 'SILVER', amount: 20, silverType: 'MEN', silverPricePerGram: 10 },
      })
      .expect(201);
    const invoiceId = created.body.invoice.id;

    const afterCreate = await prisma.silverStock.findUniqueOrThrow({
      where: { branchId_type: { branchId, type: 'MEN' } },
    });
    // استلمنا 200 ثم سددنا 20 فضة => الصافي 180 فوق ما قبل الفاتورة
    expect(afterCreate.currentGrams.toNumber()).toBe(beforeGrams + 180);

    const movsBefore = await prisma.silverMovement.count({
      where: { docId: invoiceId, reason: { in: ['SUPPLIER_INVOICE_IN', 'SUPPLIER_PAYMENT_OUT'] } },
    });
    expect(movsBefore).toBeGreaterThanOrEqual(2);

    await ctx.api.delete(`/api/suppliers/invoices/${invoiceId}`).set(auth()).expect(200);

    const afterDelete = await prisma.silverStock.findUniqueOrThrow({
      where: { branchId_type: { branchId, type: 'MEN' } },
    });
    expect(afterDelete.currentGrams.toNumber()).toBe(beforeGrams);

    const movsAfter = await prisma.silverMovement.count({
      where: { docId: invoiceId, reason: { in: ['SUPPLIER_INVOICE_IN', 'SUPPLIER_PAYMENT_OUT'] } },
    });
    expect(movsAfter).toBe(0);
  });

  it('دفعتان متزامنتان على نفس الفاتورة — واحدة تنجح والأخرى تُرفض (قفل FOR UPDATE)', async () => {
    const created = await ctx.api
      .post(`/api/suppliers/${supplierId}/invoices`)
      .set(auth())
      .send({
        branchId,
        items: [{ silverType: 'MEN', weightGrams: 10, pricePerGram: 10 }],
        terms: [{ method: 'EGP', amount: 1000 }],
      })
      .expect(201);
    const invoiceId = created.body.invoice.id;

    const [a, b] = await Promise.all([
      ctx.api.post(`/api/suppliers/invoices/${invoiceId}/payments`).set(auth()).send({ payments: [{ method: 'EGP', amount: 700 }] }),
      ctx.api.post(`/api/suppliers/invoices/${invoiceId}/payments`).set(auth()).send({ payments: [{ method: 'EGP', amount: 700 }] }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 400]);

    const payments = await prisma.supplierInvoicePayment.findMany({ where: { invoiceId } });
    const totalPaid = payments.reduce((x, p) => x + p.amount.toNumber(), 0);
    expect(totalPaid).toBe(700);
  });
});