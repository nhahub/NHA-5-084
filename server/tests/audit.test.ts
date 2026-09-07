import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { boot, loginAs, prisma, seedAdmin, seedBranchWithCashier, shutdown } from './helpers.js';

describe('تدقيق: دخول/خروج/مستخدمون/فروع', () => {
  let ctx: Awaited<ReturnType<typeof boot>>;
  let admin: string;
  let adminId: number;
  let cashierTok: string;
  const keep = { branchId: [] as number[], userId: [] as number[] };

  beforeAll(async () => {
    ctx = await boot();
    await seedAdmin();
    admin = await loginAs(ctx.api, '01000000000', 'Admin@123');
    adminId = (await prisma.user.findUniqueOrThrow({ where: { phone: '01000000000' } })).id;
    const s = await seedBranchWithCashier('ت-تدقيق-متفرع');
    keep.branchId.push(s.branchId);
    keep.userId.push(s.cashierId);
    cashierTok = await loginAs(ctx.api, `01${String(s.branchId).padStart(9, '0')}`, 'Cashier@1');
  });

  beforeEach(async () => {
    await prisma.auditLog.deleteMany({});
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: keep.userId } } });
    await prisma.branch.deleteMany({ where: { id: { in: keep.branchId } } });
    await shutdown(ctx.server);
  });

  function adminAuth() {
    return { Authorization: `Bearer ${admin}` };
  }

  async function latestAction(): Promise<Awaited<ReturnType<typeof prisma.auditLog.findFirst>>> {
    return prisma.auditLog.findFirst({ orderBy: { id: 'desc' } });
  }

  it('دخول ناجح/فاشل وخروج تُسجَّل', async () => {
    await ctx.api.post('/api/auth/login').send({ phone: '01000000000', password: 'Admin@123' }).expect(200);
    let log = await latestAction();
    expect(log!.action).toBe('LOGIN');
    expect(log!.actorId).toBe(adminId);

    await ctx.api.post('/api/auth/login').send({ phone: '01000000000', password: 'wrong-pass' }).expect(401);
    log = await latestAction();
    expect(log!.action).toBe('LOGIN_FAILED');
    expect(log!.detail).toMatchObject({ phone: '01000000000' });

    await ctx.api.post('/api/auth/logout').set(adminAuth()).expect(200);
    log = await latestAction();
    expect(log!.action).toBe('LOGOUT');
    expect(log!.actorId).toBe(adminId);

    // logout رفع tokenVersion فأُبطلت جلسة admin القديمة — نُعيد تسجيل الدخول لمتابعة الفحوصات
    admin = await loginAs(ctx.api, '01000000000', 'Admin@123');
  });

  it('إنشاء/تعديل/حذف فرع تُسجَّل', async () => {
    const branchName = `ت-تدقيق-فرع-${Date.now()}`;
    const created = await ctx.api
      .post('/api/branches')
      .set(adminAuth())
      .send({ name: branchName, address: 'قاهرة' })
      .expect(201);
    const branchId = created.body.branch.id;

    let log = await latestAction();
    expect(log!.action).toBe('BRANCH_CREATE');
    expect(log!.entityId).toBe(branchId);
    expect(log!.detail).toMatchObject({ name: branchName });

    await ctx.api.patch(`/api/branches/${branchId}`).set(adminAuth()).send({ address: 'جيزة' }).expect(200);
    log = await latestAction();
    expect(log!.action).toBe('BRANCH_UPDATE');
    expect(log!.detail).toMatchObject({ address: 'جيزة' });

    await ctx.api.delete(`/api/branches/${branchId}`).set(adminAuth()).expect(200);
    log = await latestAction();
    expect(log!.action).toBe('BRANCH_DELETE');
  });

  it('إنشاء/تعديل/حذف مستخدم تُسجَّل وكاشير لا يقرأ السجل', async () => {
    const branchFixture = await seedBranchWithCashier('ت-تدقيق-مستخدم');
    keep.branchId.push(branchFixture.branchId);
    keep.userId.push(branchFixture.cashierId);

    const reg = await ctx.api
      .post('/api/auth/register')
      .set(adminAuth())
      .send({ name: 'تدقيق-مستخدم', phone: '01077770001', password: 'Cashier@1', role: 'CASHIER', branchId: branchFixture.branchId })
      .expect(201);
    const userId = reg.body.user.id;

    let log = await latestAction();
    expect(log!.action).toBe('USER_CREATE');
    expect(log!.entityId).toBe(userId);
    expect(log!.detail).toMatchObject({ role: 'CASHIER' });

    await ctx.api.patch(`/api/users/${userId}`).set(adminAuth()).send({ isActive: false }).expect(200);
    log = await latestAction();
    expect(log!.action).toBe('USER_UPDATE');
    expect(log!.detail).toMatchObject({ changed: { isActive: false } });

    await ctx.api.delete(`/api/users/${userId}`).set(adminAuth()).expect(200);
    log = await latestAction();
    expect(log!.action).toBe('USER_DELETE');

    await ctx.api.get('/api/audit').set('Authorization', `Bearer ${cashierTok}`).expect(403);

    const listing = await ctx.api.get('/api/audit?limit=5&action=USER_DELETE').set(adminAuth()).expect(200);
    expect(listing.body.items.length).toBe(1);
    expect(listing.body.items[0].action).toBe('USER_DELETE');
  });
});