import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, loginAs, prisma, seedAdmin, seedBranchWithCashier, shutdown } from './helpers.js';

describe('silverops: بوابة الفضيلة المركزية والقيود الجديدة', () => {
  let ctx: Awaited<ReturnType<typeof boot>>;
  let admin: string;
  let branchId: number;
  let otherBranchId: number;
  const keep = { branchId: [] as number[], userId: [] as number[] };

  beforeAll(async () => {
    ctx = await boot();
    await seedAdmin();
    admin = await loginAs(ctx.api, '01000000000', 'Admin@123');
    const s = await seedBranchWithCashier('ت-فضة-أ');
    const o = await seedBranchWithCashier('ت-فضة-ب');
    branchId = s.branchId;
    otherBranchId = o.branchId;
    keep.branchId.push(branchId, otherBranchId);
    keep.userId.push(s.cashierId, o.cashierId);
    await prisma.silverStock.create({ data: { branchId, type: 'MEN', currentGrams: 500, minStockGrams: 0 } });
    await prisma.silverStock.create({ data: { branchId, type: 'SCRAP', currentGrams: 300, minStockGrams: 0 } });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: keep.userId } } });
    await prisma.branch.deleteMany({ where: { id: { in: keep.branchId } } });
    await shutdown(ctx.server);
  });

  function auth() {
    return { Authorization: `Bearer ${admin}` };
  }

  it('تحويل كسر→رجالي يحرر حركتين ويوازن الأرصدة', async () => {
    const res = await ctx.api
      .post(`/api/branches/${branchId}/silver/convert`)
      .set(auth())
      .send({ gramsIn: 100, toType: 'MEN', pricePerGramTarget: 55 })
      .expect(201);
    expect(res.body.conversion.toType).toBe('MEN');

    const scrap = await prisma.silverStock.findUniqueOrThrow({ where: { branchId_type: { branchId, type: 'SCRAP' } } });
    const men = await prisma.silverStock.findUniqueOrThrow({ where: { branchId_type: { branchId, type: 'MEN' } } });
    expect(scrap.currentGrams.toNumber()).toBe(200);
    expect(men.currentGrams.toNumber()).toBe(600);

    const out = await prisma.silverMovement.findFirstOrThrow({
      where: { reason: 'CONVERSION_OUT', docId: res.body.conversion.id },
    });
    const inn = await prisma.silverMovement.findFirstOrThrow({
      where: { reason: 'CONVERSION_IN', docId: res.body.conversion.id, type: 'MEN' },
    });
    expect(out.deltaGrams.toNumber()).toBe(-100);
    expect(inn.deltaGrams.toNumber()).toBe(100);
  });

  it('تحويل نحو BULLION وبنود نقل BULLION مرفوضة عند التحقق (zod)', async () => {
    await ctx.api
      .post(`/api/branches/${branchId}/silver/convert`)
      .set(auth())
      .send({ gramsIn: 10, toType: 'BULLION', pricePerGramTarget: 60 })
      .expect(400);

    await ctx.api
      .post(`/api/branches/${branchId}/silver/transfer`)
      .set(auth())
      .send({ toBranchId: otherBranchId, lines: [{ type: 'BULLION', grams: 5 }] })
      .expect(400);
  });

  it('تعديل يدوي BULLION مرفوض، MEN يقبل ويكتب حركة MANUAL', async () => {
    await ctx.api
      .post(`/api/branches/${branchId}/silver/adjust`)
      .set(auth())
      .send({ type: 'BULLION', deltaGrams: 5 })
      .expect(400);

    const res = await ctx.api
      .post(`/api/branches/${branchId}/silver/adjust`)
      .set(auth())
      .send({ type: 'MEN', deltaGrams: 10, note: 'تسوية اختبار' })
      .expect(200);
    expect(res.body.stock.currentGrams).toBe(610);

    const mov = await prisma.silverMovement.findFirstOrThrow({
      where: { reason: 'MANUAL', note: 'تسوية اختبار' },
    });
    expect(mov.type).toBe('MEN');
    expect(mov.deltaGrams.toNumber()).toBe(10);
  });
});