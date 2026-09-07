import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, loginAs, seedAdmin, shutdown } from './helpers.js';

describe('المصادقة على قاعدة الاختبار (pos_gold_test)', () => {
  let ctx: Awaited<ReturnType<typeof boot>>;

  beforeAll(async () => {
    ctx = await boot();
    await seedAdmin();
  });

  afterAll(async () => {
    await shutdown(ctx.server);
  });

  it('تسجيل دخول أدمن + جلب الحساب الحالي', async () => {
    const token = await loginAs(ctx.api, '01000000000', 'Admin@123');
    const me = await ctx.api
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(me.body.user.role).toBe('ADMIN');
    expect(me.body.user.id).toBeGreaterThan(0);
  });

  it('توكن مرفوض يرد بـ 401', async () => {
    await ctx.api.get('/api/auth/me').set('Authorization', 'Bearer fake').expect(401);
  });

  it('logout يحذف جلسة الجهاز الحالي فقط ولا يُبطل الأجهزة الأخرى', async () => {
    // جهاز 1 يدخل
    const login1 = await ctx.api
      .post('/api/auth/login')
      .send({ phone: '01000000000', password: 'Admin@123' })
      .expect(200);
    const tok1 = login1.body.accessToken as string;
    const ref1 = login1.body.refreshToken as string;

    // جهاز 2 يدخل (جلسة منفصلة)
    const login2 = await ctx.api
      .post('/api/auth/login')
      .send({ phone: '01000000000', password: 'Admin@123' })
      .expect(200);
    const tok2 = login2.body.accessToken as string;
    const ref2 = login2.body.refreshToken as string;

    // جهاز 1 يعمل عاديًا
    await ctx.api.get('/api/auth/me').set('Authorization', `Bearer ${tok1}`).expect(200);

    // جهاز 1 يسجّل خروجًا (يرسل توكن تحديثه فقط)
    await ctx.api.post('/api/auth/logout').set('Authorization', `Bearer ${tok1}`).send({ refreshToken: ref1 }).expect(200);

    // جهاز 1: لا يمكن تحديث الجلسة بعد الخروج
    await ctx.api.post('/api/auth/refresh').set('Authorization', `Bearer ${ref1}`).expect(401);

    // جهاز 2 لا يزال نشطًا تمامًا
    await ctx.api.get('/api/auth/me').set('Authorization', `Bearer ${tok2}`).expect(200);
    await ctx.api.post('/api/auth/refresh').set('Authorization', `Bearer ${ref2}`).expect(200);
  });
});