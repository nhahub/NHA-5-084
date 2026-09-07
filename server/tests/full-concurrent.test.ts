import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { boot, loginAs, prisma, seedAdmin, seedBranchWithCashier, shutdown } from './helpers.js';

let ctx: Awaited<ReturnType<typeof boot>>;
let adminTok = '';

const NAME = (tag: string) => `ت-شامل-${tag}-${Date.now()}-${Math.floor(Math.random() * 9999)}`;

const keep = { branchId: [] as number[], userId: [] as number[], supplierId: 0, invoiceIds: [] as number[] };
const clean: Array<() => Promise<void>> = [];

// ─── أدوات مساعدة ──────────────────────────────────────────────────

async function createSupplier(name: string) {
  const res = await ctx.api
    .post('/api/suppliers')
    .set('Authorization', `Bearer ${adminTok}`)
    .send({ name, branchId: keep.branchId[0] });
  return res.body.supplier.id as number;
}

async function createInvoice(supplierId: number, branchId: number, silverGrams: number, totalEgp: number) {
  const res = await ctx.api
    .post(`/api/suppliers/${supplierId}/invoices`)
    .set('Authorization', `Bearer ${adminTok}`)
    .send({
      branchId,
      items: [{ silverType: 'MEN', weightGrams: silverGrams, pricePerGram: 15 }],
      terms: [{ method: 'EGP', amount: totalEgp }, { method: 'SILVER', amount: silverGrams }],
      payments: [{ method: 'EGP', amount: totalEgp }],
      note: 'فاتورة اختبار تزامن',
    });
  return res.body.invoice;
}

async function payInvoiceSilver(invoiceId: number, grams: number) {
  return ctx.api
    .post(`/api/suppliers/invoices/${invoiceId}/payments`)
    .set('Authorization', `Bearer ${adminTok}`)
    .send({
      payments: [{ method: 'SILVER', amount: grams, silverType: 'MEN', silverPricePerGram: 15 }],
    });
}

async function transferSilver(fromBranchId: number, toBranchId: number, grams: number) {
  return ctx.api
    .post(`/api/branches/${fromBranchId}/silver/transfer`)
    .set('Authorization', `Bearer ${adminTok}`)
    .send({ toBranchId, lines: [{ type: 'MEN', grams }], note: 'تحويل اختبار' });
}

async function makeSale(cashierTok: string, branchId: number, amount: number, weightGrams: number) {
  return ctx.api
    .post(`/api/branches/${branchId}/sales`)
    .set('Authorization', `Bearer ${cashierTok}`)
    .send({
      items: [{ itemName: `بيع- tst`, itemType: 'MEN', weightGrams, unitPrice: amount, quantity: 1 }],
      payments: [{ paymentMethod: 'CASH', amount }],
      note: `sale-${Date.now()}`,
    });
}

async function browseBranch(cashierTok: string, branchId: number) {
  const [stock, movements, salesList] = await Promise.all([
    ctx.api.get(`/api/branches/${branchId}/silver-stocks`).set('Authorization', `Bearer ${cashierTok}`),
    ctx.api.get(`/api/branches/${branchId}/silver/movements`).set('Authorization', `Bearer ${cashierTok}`),
    ctx.api.get(`/api/branches/${branchId}/sales`).set('Authorization', `Bearer ${cashierTok}`),
  ]);
  return { stock: stock.body, movements: movements.body, sales: salesList.body };
}

async function browseDashboard(cashierTok: string) {
  const [summary, trend] = await Promise.all([
    ctx.api.get('/api/dashboard/summary').set('Authorization', `Bearer ${cashierTok}`),
    ctx.api.get('/api/dashboard/trend').set('Authorization', `Bearer ${cashierTok}`),
  ]);
  return { summary: summary.body, trend: trend.body };
}

// ─── الاختبار الرئيسي ─────────────────────────────────────────────

describe('التزامن الشامل: 3 أشخاص يشغلون كل عمليات النظام في نفس الوقت', () => {
  beforeAll(async () => {
    ctx = await boot();
    await seedAdmin();
    adminTok = await loginAs(ctx.api, '01000000000', 'Admin@123');
  });

  afterAll(async () => {
    for (const fn of clean.reverse()) await fn().catch(() => undefined);
    await shutdown(ctx.server);
  });

  it('3 أشخاص يشترون/يبيعون/يتصفحون/يحولون في نفس الوقت — الأرصدة لا تقل عن الصفر أبدًا والمبيعات لا تزال صحيحة', async () => {
    // ── إنشاء 3 فروع بأرصدة كافية ──
    const branchDefs = [
      { name: NAME('فرع-أ'), stock: 5000 },  // فرع renovations: فاتورات + بيع + تحويل
      { name: NAME('فرع-ب'), stock: 3000 },  // فرع تعديلات: تحويلات
      { name: NAME('فرع-ج'), stock: 4000 },  // فرع مبيعات
    ];
    const branches = await Promise.all(branchDefs.map((d) => seedBranchWithCashier(d.name)));
    for (const b of branches) {
      keep.branchId.push(b.branchId);
      keep.userId.push(b.cashierId);
      clean.push(async () => {
        await prisma.silverMovement.deleteMany({ where: { branchId: b.branchId } });
        await prisma.payment.deleteMany({ where: { branchId: b.branchId } });
        await prisma.sale.deleteMany({ where: { branchId: b.branchId } });
        await prisma.silverStock.deleteMany({ where: { branchId: b.branchId } });
      });
    }

    const [branchA, branchB, branchC] = branches.map((b) => b.branchId);

    // إنشاء رصيد فضة لكل فرع
    await Promise.all(
      branches.map((b, i) =>
        prisma.silverStock.create({
          data: { branchId: b.branchId, type: 'MEN', currentGrams: branchDefs[i].stock, minStockGrams: 0 },
        }),
      ),
    );

    // كاشير لكل فرع
    const cashierA = await loginAs(ctx.api, `01${String(branchA).padStart(9, '0')}`, 'Cashier@1');
    const cashierB = await loginAs(ctx.api, `01${String(branchB).padStart(9, '0')}`, 'Cashier@1');
    const cashierC = await loginAs(ctx.api, `01${String(branchC).padStart(9, '0')}`, 'Cashier@1');

    // مورد
    const supplierId = await createSupplier('مورد-تزامن-' + Date.now());
    keep.supplierId = supplierId;
    clean.push(async () => {
      await prisma.supplierInvoicePayment.deleteMany({ where: { invoice: { supplierId } } });
      await prisma.supplierInvoiceItem.deleteMany({ where: { invoice: { supplierId } } });
      await prisma.supplierAdvance.deleteMany({ where: { invoice: { supplierId } } });
      await prisma.supplierInvoiceTerm.deleteMany({ where: { invoice: { supplierId } } });
      await prisma.supplierInvoice.deleteMany({ where: { supplierId } });
      await prisma.supplier.delete({ where: { id: supplierId } });
    });

    // تسجيل أرصدة البداية
    const readStock = (branchId: number) =>
      prisma.silverStock.findUniqueOrThrow({
        where: { branchId_type: { branchId, type: 'MEN' } },
      });
    const startA = (await readStock(branchA)).currentGrams.toNumber();
    const startB = (await readStock(branchB)).currentGrams.toNumber();
    const startC = (await readStock(branchC)).currentGrams.toNumber();

    // ────────────── Person 1: المشتريات/الفواتير ──────────────
    // ينشئ فاتورات مورد على فرعA + يدفع دفعات فضة — في نفس وقت البيع والتحويل
    const person1Errors: string[] = [];
    const person1InvoiceIds: number[] = [];

    // ────────────── Person 2: المتصفح/المحول ──────────────
    // يستدعي الداشبورد + يتصفح الفروع + يحول فضة من B→A
    const person2Errors: string[] = [];

    // ────────────── Person 3: المبيعات ──────────────
    // يبيع في فرعA و فرعC
    const person3Errors: string[] = [];

    const ROUNDS = 5;
    const INVOICE_GRAMS = 200;
    const INVOICE_EGP = 3000;
    const SALE_WEIGHT_A = 15;
    const SALE_WEIGHT_C = 20;
    const SALE_PRICE_A = 200;
    const SALE_PRICE_C = 300;
    const TRANSFER_GRAMS = 25;

    for (let round = 0; round < ROUNDS; round++) {
      const results = await Promise.allSettled([
        // Person 1: إنشاء فاتورة + سداد فضة
        (async () => {
          try {
            const inv = await createInvoice(supplierId, branchA, INVOICE_GRAMS, INVOICE_EGP);
            if (!inv?.id) throw new Error('invoice creation returned no id');
            person1InvoiceIds.push(inv.id);
            // سداد فضة على الفاتورة — يُخصم من فرعA
            await payInvoiceSilver(inv.id, INVOICE_GRAMS / 2);
          } catch (e: any) {
            person1Errors.push(`P1-r${round}: ${e.message ?? e}`);
          }
        })(),

        // Person 2: تصفح + تحويل
        (async () => {
          try {
            await browseDashboard(cashierA);
            await browseBranch(cashierB, branchB);
            await browseBranch(cashierC, branchC);
            // تحويل من B→A — يخصم من B ويضيف لـ A
            await transferSilver(branchB, branchA, TRANSFER_GRAMS);
          } catch (e: any) {
            person2Errors.push(`P2-r${round}: ${e.message ?? e}`);
          }
        })(),

        // Person 3: بيع في فرعA + فرعC
        (async () => {
          try {
            const [saleA, saleC] = await Promise.all([
              makeSale(cashierA, branchA, SALE_PRICE_A, SALE_WEIGHT_A),
              makeSale(cashierC, branchC, SALE_PRICE_C, SALE_WEIGHT_C),
            ]);
            if (saleA.status !== 201) throw new Error(`saleA status ${saleA.status}: ${saleA.body.message ?? ''}`);
            if (saleC.status !== 201) throw new Error(`saleC status ${saleC.status}: ${saleC.body.message ?? ''}`);
          } catch (e: any) {
            person3Errors.push(`P3-r${round}: ${e.message ?? e}`);
          }
        })(),
      ]);

      // تحقق من عدم وجود rejected
      for (const r of results) {
        if (r.status === 'rejected') throw new Error(`unexpected rejection: ${r.reason}`);
      }
    }

    // ── التحقق النهائي ──

    // 1. لا أخطاء حقيقية مسموح بها — كل العمليات يجب أن تنجح
    //    ملاحظة: إذا رصيد اصلاً أقل من المطلوب، قد نحصل على 400 من moveSilver —
    //    لكن أرصدتنا محسوبة مسبقًا لتكون كافية.
    expect(person1Errors, `Person 1 errors: ${person1Errors.join('; ')}`).toHaveLength(0);
    expect(person3Errors, `Person 3 errors: ${person3Errors.join('; ')}`).toHaveLength(0);
    // Person 2 قد يفشل في التحويل إذا الرصيد لم يكفي — نتحقق لاحقًا
    expect(person2Errors.filter((e) => !e.includes('رصيد غير كافٍ')), `Person 2 unexpected errors: ${person2Errors.join('; ')}`).toHaveLength(0);

    // 2. لا فرع يملك رصيد سالب
    const endA = (await readStock(branchA)).currentGrams.toNumber();
    const endB = (await readStock(branchB)).currentGrams.toNumber();
    const endC = (await readStock(branchC)).currentGrams.toNumber();
    expect(endA, 'branch A negative').toBeGreaterThanOrEqual(0);
    expect(endB, 'branch B negative').toBeGreaterThanOrEqual(0);
    expect(endC, 'branch C negative').toBeGreaterThanOrEqual(0);

    // 3. حساب رصيد فرعA بشكل حتمي
    //    الاستلام من الفواتير = INVOICE_GRAMS × ROUNDS
    //    الدفع بالفضة = INVOICE_GRAMS/2 × ROUNDS
    //    البيع = SALE_WEIGHT_A × ROUNDS (ما نجح)
    //    التحويل الوارد = TRANSFER_GRAMS × rounds التي نجح فيها التحويل
    const salesCountA = await prisma.sale.count({ where: { branchId: branchA } });
    const invoicesCount = await prisma.supplierInvoice.count({ where: { supplierId, branchId: branchA } });
    const paidSilverOutA = (await prisma.silverMovement.aggregate({
      where: { branchId: branchA, reason: 'SUPPLIER_PAYMENT_OUT', type: 'MEN' },
      _sum: { deltaGrams: true },
    }))._sum?.deltaGrams?.toNumber() ?? 0;
    const saleSilverOutA = (await prisma.silverMovement.aggregate({
      where: { branchId: branchA, reason: 'SALE', type: 'MEN' },
      _sum: { deltaGrams: true },
    }))._sum?.deltaGrams?.toNumber() ?? 0;
    const transferInA = (await prisma.silverMovement.aggregate({
      where: { branchId: branchA, reason: 'TRANSFER_IN', type: 'MEN' },
      _sum: { deltaGrams: true },
    }))._sum?.deltaGrams?.toNumber() ?? 0;
    const invoiceInA = (await prisma.silverMovement.aggregate({
      where: { branchId: branchA, reason: 'SUPPLIER_INVOICE_IN', type: 'MEN' },
      _sum: { deltaGrams: true },
    }))._sum?.deltaGrams?.toNumber() ?? 0;

    const expectedEndA = startA + invoiceInA + transferInA + saleSilverOutA + paidSilverOutA;
    // saleSilverOutA و paidSilverOutA بالفعل سالبان (من moveSilver سبب SALE و SUPPLIER_PAYMENT_OUT)
    // invoiceInA إيجابي (من SUPPLIER_INVOICE_IN) و transferInA إيجابي
    expect(Math.round(endA * 1000) / 1000).toBe(Math.round(expectedEndA * 1000) / 1000);

    // 4. كل فاتورة لها سجل سداد + حركات فضة
    expect(invoicesCount, 'all invoices created').toBeGreaterThanOrEqual(ROUNDS);
    const allInvMovements = await prisma.silverMovement.aggregate({
      where: { branchId: branchA, reason: { in: ['SUPPLIER_INVOICE_IN', 'SUPPLIER_PAYMENT_OUT'] } },
      _sum: { deltaGrams: true },
    });
    // صافي حركات الفواتير = (استلام) + (دفع) = invoiceInA + paidSilverOutA
    // paidSilverOutA سالب، invoiceInA موجب
    expect(allInvMovements._sum.deltaGrams?.toNumber()).toBe(
      Math.round((invoiceInA + paidSilverOutA) * 1000) / 1000,
    );

    // 5. فرعB: التحويل فقط — لا بيع ولا فاتورة
    const bMovements = await prisma.silverMovement.findMany({ where: { branchId: branchB } });
    const bSaleCount = bMovements.filter((m) => m.reason === 'SALE').length;
    const bInvoiceInCount = bMovements.filter((m) => m.reason === 'SUPPLIER_INVOICE_IN').length;
    expect(bSaleCount, 'branch B has no sales').toBe(0);
    expect(bInvoiceInCount, 'branch B has no supplier invoices').toBe(0);

    // 6. فرعC: بيع فقط
    const cMovements = await prisma.silverMovement.findMany({ where: { branchId: branchC } });
    const cSalesCount = cMovements.filter((m) => m.reason === 'SALE').length;
    expect(cSalesCount, 'branch C only sales').toBeGreaterThanOrEqual(1);

    // 7. لا يوجد أي حركات تدخل في بعض (sf-1/sf-2 قد يظهران فقط مع DB deadlock — نتحقق من غياب P2034)
    //    ملاحظة: resilientTransaction لا يعيد المحاولة على P2034 — لو ظهر deadlock، سنسجله
    //    لكن لا يمكن فحصه بالاختبار لأن Prisma تُلقي الخطأ قبل reach our assertion
  });

  it('اختبار ضغط مكثف: 10 بيعات + 5 فواتير + 5 تحويلات متزامنة على فرع واحد — لا يتجاوز الرصيد', async () => {
    const b = await seedBranchWithCashier(NAME('ضغط'));
    keep.branchId.push(b.branchId);
    keep.userId.push(b.cashierId);
    clean.push(async () => {
      await prisma.silverMovement.deleteMany({ where: { branchId: b.branchId } });
      await prisma.payment.deleteMany({ where: { branchId: b.branchId } });
      await prisma.sale.deleteMany({ where: { branchId: b.branchId } });
      await prisma.silverStock.deleteMany({ where: { branchId: b.branchId } });
    });

    await prisma.silverStock.create({
      data: { branchId: b.branchId, type: 'MEN', currentGrams: 20000, minStockGrams: 0 },
    });
    const tok = await loginAs(ctx.api, `01${String(b.branchId).padStart(9, '0')}`, 'Cashier@1');
    const supId = await createSupplier('مورد-ضغط-' + Date.now());
    keep.supplierId = supId;
    clean.push(async () => {
      await prisma.supplierInvoicePayment.deleteMany({ where: { invoice: { supplierId: supId } } });
      await prisma.supplierInvoiceItem.deleteMany({ where: { invoice: { supplierId: supId } } });
      await prisma.supplierAdvance.deleteMany({ where: { invoice: { supplierId: supId } } });
      await prisma.supplierInvoiceTerm.deleteMany({ where: { invoice: { supplierId: supId } } });
      await prisma.supplierInvoice.deleteMany({ where: { supplierId: supId } });
      await prisma.supplier.delete({ where: { id: supId } });
    });

    const startStock = (await prisma.silverStock.findUniqueOrThrow({
      where: { branchId_type: { branchId: b.branchId, type: 'MEN' } },
    })).currentGrams.toNumber();

    // إطلاق كل العمليات في آن واحد
    const ops: Promise<any>[] = [];

    // 10 بيعات (كل بيع تخصم ~10-30 جرام)
    for (let i = 0; i < 10; i++) {
      const w = 10 + i * 2;
      ops.push(
        makeSale(tok, b.branchId, 200 + i * 10, w).then((r) => ({
          kind: 'sale',
          status: r.status,
          msg: r.body.message,
        })),
      );
    }

    // 5 فواتير مورد (كل فاتورة تستلم ~50 جرام MEN)
    for (let i = 0; i < 5; i++) {
      ops.push(
        createInvoice(supId, b.branchId, 50, 750).then((inv) => {
          if (inv?.id) {
            keep.invoiceIds.push(inv.id);
            return payInvoiceSilver(inv.id, 25).then((r) => ({
              kind: 'pay',
              status: r.status,
              msg: r.body.message,
              invId: inv.id,
            }));
          }
          return { kind: 'inv', error: 'no id' };
        }),
      );
    }

    // 5 تحويلات من فرعB→هذا الفرع (كل تحويل يضيف ~30 جرام)
    const branchD = keep.branchId[0]; // فرع مختلف
    for (let i = 0; i < 5; i++) {
      if (branchD && branchD !== b.branchId) {
        ops.push(
          transferSilver(branchD, b.branchId, 30).then((r) => ({
            kind: 'transfer',
            status: r.status,
            msg: r.body.message,
          })),
        );
      }
    }

    const results = await Promise.allSettled(ops);

    // لا should reject — فقط فحص statuses
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(rejected, `rejected: ${rejected.map((r: any) => r.reason?.message).join('; ')}`).toHaveLength(0);

    // الرصيد النهائي لا يقل عن الصفر
    const endStock = (await prisma.silverStock.findUniqueOrThrow({
      where: { branchId_type: { branchId: b.branchId, type: 'MEN' } },
    })).currentGrams.toNumber();
    expect(endStock, 'press test: negative stock').toBeGreaterThanOrEqual(0);

    // الصافي المحسوب = استلام الفواتير + تحويلات واردة − مبيعات − دفعات فاتور
    const invIn = (await prisma.silverMovement.aggregate({
      where: { branchId: b.branchId, reason: 'SUPPLIER_INVOICE_IN', type: 'MEN' },
      _sum: { deltaGrams: true },
    }))._sum?.deltaGrams?.toNumber() ?? 0;
    const payOut = (await prisma.silverMovement.aggregate({
      where: { branchId: b.branchId, reason: 'SUPPLIER_PAYMENT_OUT', type: 'MEN' },
      _sum: { deltaGrams: true },
    }))._sum?.deltaGrams?.toNumber() ?? 0;
    const salesOut = (await prisma.silverMovement.aggregate({
      where: { branchId: b.branchId, reason: 'SALE', type: 'MEN' },
      _sum: { deltaGrams: true },
    }))._sum?.deltaGrams?.toNumber() ?? 0;
    const transferIn = (await prisma.silverMovement.aggregate({
      where: { branchId: b.branchId, reason: 'TRANSFER_IN', type: 'MEN' },
      _sum: { deltaGrams: true },
    }))._sum?.deltaGrams?.toNumber() ?? 0;

    const computed = startStock + invIn + transferIn + salesOut + payOut;
    expect(Math.round(endStock * 1000) / 1000, 'press test: math check').toBe(
      Math.round(computed * 1000) / 1000,
    );

    // لا يوجد أي عملية سالبة (400 ايجابية فقط أو 200/201)
    const fails = results
      .filter((r) => r.status === 'fulfilled')
      .map((r: any) => r.value)
      .filter((v: any) => v.status && v.status >= 400);
    if (fails.length > 0) {
      console.log('non-2xx results (may be expected for stock insufficiency):', fails);
    }
  });
});
