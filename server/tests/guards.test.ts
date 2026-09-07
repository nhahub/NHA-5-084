import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { boot, loginAs, prisma, seedAdmin, seedBranchWithCashier, shutdown } from './helpers.js';

describe('حماية من فلانة: إبطال جلسات + حارس حذف المستخدم + صلاحيات الفروع', () => {
  let ctx: Awaited<ReturnType<typeof boot>>;
  let admin: string;
  const keep = { branchId: [] as number[], userId: [] as number[] };

  beforeAll(async () => {
    ctx = await boot();
    await seedAdmin();
    admin = await loginAs(ctx.api, '01000000000', 'Admin@123');
  });

  afterAll(async () => {
    await prisma.branch.deleteMany({ where: { id: { in: keep.branchId } } });
    await prisma.user.deleteMany({ where: { id: { in: keep.userId } } });
    await shutdown(ctx.server);
  });

  async function makeCashier(phone: string, branchId: number): Promise<{ id: number }> {
    const u = await prisma.user.create({
      data: {
        name: `كاشير ${phone}`,
        phone,
        passwordHash: await bcrypt.hash('Cashier@1', 4),
        role: 'CASHIER',
        isActive: true,
        branchId,
      },
    });
    keep.userId.push(u.id);
    return u;
  }

  it('تعطيل مستخدم يبطل توكناته الحالية فورًا', async () => {
    const br = await seedBranchWithCashier('ت-إبطال');
    keep.branchId.push(br.branchId);
    const u = await makeCashier('01099990001', br.branchId);
    const token = await loginAs(ctx.api, '01099990001', 'Cashier@1');

    await ctx.api
      .patch(`/api/users/${u.id}`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ isActive: false })
      .expect(200);

    await ctx.api.get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(401);

    await ctx.api.patch(`/api/users/${u.id}`).set('Authorization', `Bearer ${admin}`).send({ isActive: true }).expect(200);
  });

  it('مستخدم معطّل لا يستطيع تسجيل الدخول من جديد ولا يمر refresh رغم الصحة', async () => {
    const br = await seedBranchWithCashier('ت-إبطال-دخول');
    keep.branchId.push(br.branchId);
    const u = await makeCashier('01099990004', br.branchId);

    const login = await ctx.api.post('/api/auth/login').send({ phone: '01099990004', password: 'Cashier@1' }).expect(200);
    const { accessToken, refreshToken } = login.body as { accessToken: string; refreshToken: string };

    // تعطيل الحساب
    await ctx.api
      .patch(`/api/users/${u.id}`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ isActive: false })
      .expect(200);

    // دخول جديد بكلمة مرور صحيحة → مرفوض رغم الصحة
    await ctx.api.post('/api/auth/login').send({ phone: '01099990004', password: 'Cashier@1' }).expect(403);

    // refresh بـ refreshToken صالح صادر قبل التعطيل → مرفوض (403 لأن الحساب محظور)
    await ctx.api.post('/api/auth/refresh').set('Authorization', `Bearer ${refreshToken}`).expect(403);

    // access token القديم أثناء التعطيل → مرفوض (تفحص مسارات محمية)
    await ctx.api.get('/api/branches').set('Authorization', `Bearer ${accessToken}`).expect(401);

    await ctx.api.patch(`/api/users/${u.id}`).set('Authorization', `Bearer ${admin}`).send({ isActive: true }).expect(200);
    // بعد إعادة التفعيل يعود الدخول طبيعيًا
    await ctx.api.post('/api/auth/login').send({ phone: '01099990004', password: 'Cashier@1' }).expect(200);
  });

  it('حذف مستخدم لديه مبيعات مرفوض — حذف بلا مبيعات مسموح', async () => {
    const { branchId } = await seedBranchWithCashier('ت-حارس-مستخدم');
    keep.branchId.push(branchId);
    await prisma.silverStock.create({ data: { branchId, type: 'MEN', currentGrams: 100, minStockGrams: 0 } });

    const withSales = await makeCashier('01099990002', branchId);
    const withoutSales = await makeCashier('01099990003', branchId);

    // بيعة واحدة بحيث يفشل الحذف
    const cTok = await loginAs(ctx.api, '01099990002', 'Cashier@1');
    await ctx.api
      .post(`/api/branches/${branchId}/sales`)
      .set('Authorization', `Bearer ${cTok}`)
      .send({
        items: [{ itemName: 'قطعة اختبار', itemType: 'MEN', weightGrams: 10, unitPrice: 50, quantity: 1 }],
        payments: [{ paymentMethod: 'CASH', amount: 50 }],
      })
      .expect(201);

    await ctx.api.delete(`/api/users/${withSales.id}`).set('Authorization', `Bearer ${admin}`).expect(400);
    await ctx.api.delete(`/api/users/${withoutSales.id}`).set('Authorization', `Bearer ${admin}`).expect(200);
  });

  it('كاشير لا يصل لفرع آخر (مصفوفة الصلاحيات)', async () => {
    const a = await seedBranchWithCashier('ت-صلاحيات-أ');
    const b = await seedBranchWithCashier('ت-صلاحيات-ب');
    keep.branchId.push(a.branchId, b.branchId);

    const cTok = await loginAs(ctx.api, `01${String(a.branchId).padStart(9, '0')}`, 'Cashier@1');

    await ctx.api.get(`/api/branches/${b.branchId}/silver-stocks`).set('Authorization', `Bearer ${cTok}`).expect(403);
    await ctx.api.get(`/api/branches/${a.branchId}/silver-stocks`).set('Authorization', `Bearer ${cTok}`).expect(200);
  });

  it('حذف فرع له تاريخ مالي مرفوض — فرع فارغ مسموح', async () => {
    const withHistory = await seedBranchWithCashier('ت-حارس-فرع');
    keep.branchId.push(withHistory.branchId);
    await prisma.silverStock.create({ data: { branchId: withHistory.branchId, type: 'MEN', currentGrams: 50, minStockGrams: 0 } });
    const cTok = await loginAs(ctx.api, `01${String(withHistory.branchId).padStart(9, '0')}`, 'Cashier@1');
    await ctx.api
      .post(`/api/branches/${withHistory.branchId}/sales`)
      .set('Authorization', `Bearer ${cTok}`)
      .send({
        items: [{ itemName: 'قطعة اختبار', itemType: 'MEN', weightGrams: 5, unitPrice: 100, quantity: 1 }],
        payments: [{ paymentMethod: 'CASH', amount: 100 }],
      })
      .expect(201);

    await ctx.api.delete(`/api/branches/${withHistory.branchId}`).set('Authorization', `Bearer ${admin}`).expect(400);

    const empty = await ctx.api
      .post('/api/branches')
      .set('Authorization', `Bearer ${admin}`)
      .send({ name: 'ت-فرع-فارغ', address: 'x' })
      .expect(201);
    const emptyId = empty.body.branch.id;
    await ctx.api.delete(`/api/branches/${emptyId}`).set('Authorization', `Bearer ${admin}`).expect(200);
  });

  it('تحويل مبسبكين متزامن يستنزفا رصيد 1 — أحدهما يُرفض ولا يمر الخصم السالب', async () => {
    const a = await seedBranchWithCashier('ت-سبايك-أ');
    const b = await seedBranchWithCashier('ت-سبايك-ب');
    keep.branchId.push(a.branchId, b.branchId);

    const bullionType = await prisma.bullionType.create({ data: { name: `سبيكة سباق ${Date.now()}` } });
    const weight = 100;
    await prisma.branchBullion.create({
      data: { branchId: a.branchId, bullionTypeId: bullionType.id, weightPerBullion: weight, count: 1 },
    });

    const transfer = () =>
      ctx.api
        .post(`/api/branches/${a.branchId}/bullions/transfer`)
        .set('Authorization', `Bearer ${admin}`)
        .send({
          toBranchId: b.branchId,
          items: [{ bullionTypeId: bullionType.id, weightPerBullion: weight, count: 1 }],
        });

    const [r1, r2] = await Promise.all([transfer(), transfer()]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 400]);

    const remaining = await prisma.branchBullion.findUniqueOrThrow({
      where: {
        branchId_bullionTypeId_weightPerBullion: {
          branchId: a.branchId,
          bullionTypeId: bullionType.id,
          weightPerBullion: weight,
        },
      },
    });
    expect(remaining.count).toBe(0);
  });
});