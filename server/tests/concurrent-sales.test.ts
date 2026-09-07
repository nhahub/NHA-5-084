import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, loginAs, prisma, seedAdmin, seedBranchWithCashier, shutdown } from './helpers.js';

interface BranchFixture {
  branchId: number;
  cashierTok: string;
  cashierId: number;
}

async function makeBranch(name: string, stockGrams: number): Promise<BranchFixture> {
  const s = await seedBranchWithCashier(name);
  await prisma.silverStock.create({ data: { branchId: s.branchId, type: 'MEN', currentGrams: stockGrams, minStockGrams: 0 } });
  const cashierTok = await loginAs(ctx.api, `01${String(s.branchId).padStart(9, '0')}`, 'Cashier@1');
  return { branchId: s.branchId, cashierTok, cashierId: s.cashierId };
}

let ctx: Awaited<ReturnType<typeof boot>>;
const keep = { branchId: [] as number[], userId: [] as number[] };
const clean: Array<() => Promise<void>> = [];

const NAME = () => `ت-تزامن-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

function makeSaleBody(w: number, mth: 'CASH' | 'CARD' | 'WALLET', tag: string, itemName: string) {
  const price = Math.round(w * 12.5 * 100) / 100;
  return {
    items: [{ itemName, itemType: 'MEN', weightGrams: w, unitPrice: price, quantity: 1 }],
    payments: [{ paymentMethod: mth, amount: price }],
    note: tag,
  };
}

describe('التزامن: بيعتان بنفس الفرع + 3 بيعات بفروع مختلفة', () => {
  beforeAll(async () => {
    ctx = await boot();
    await seedAdmin();
    void (await loginAs(ctx.api, '01000000000', 'Admin@123'));
  });

  afterAll(async () => {
    for (const fn of clean.reverse()) await fn().catch(() => undefined);
    await shutdown(ctx.server);
  });

  it('بيعتان متزامنتان بنفس الفرع: كلتاهما تنجح ويُخصم الوزن مرتين بدقة والمالية والحركات سليمة', async () => {
    const b = await makeBranch(NAME(), 1000);
    keep.branchId.push(b.branchId);
    keep.userId.push(b.cashierId);
    clean.push(async () => {
      await prisma.silverMovement.deleteMany({ where: { branchId: b.branchId } });
      await prisma.payment.deleteMany({ where: { branchId: b.branchId } });
      await prisma.sale.deleteMany({ where: { branchId: b.branchId } });
      await prisma.silverStock.deleteMany({ where: { branchId: b.branchId } });
    });

    const payload1 = makeSaleBody(140, 'CASH', 'same-branch #1', 'بائع-أ');
    const payload2 = makeSaleBody(80, 'CARD', 'same-branch #2', 'بائع-ب');

    // إطلاق متزامن فعلي (Promise.all) — مع تكرار لنكشف أي سباق
    for (let round = 0; round < 3; round++) {
      const [a, b2] = await Promise.all([
        ctx.api.post(`/api/branches/${b.branchId}/sales`).set('Authorization', `Bearer ${b.cashierTok}`).send(payload1),
        ctx.api.post(`/api/branches/${b.branchId}/sales`).set('Authorization', `Bearer ${b.cashierTok}`).send(payload2),
      ]);
      expect(a.status, `round ${round}: A status`).toBe(201);
      expect(b2.status, `round ${round}: B status`).toBe(201);

      const stock = await prisma.silverStock.findUniqueOrThrow({
        where: { branchId_type: { branchId: b.branchId, type: 'MEN' } },
      });
      // بدأت 1000؛ كل جولة تخصم 140+80=220
      expect(stock.currentGrams.toNumber(), `round ${round}: stock`).toBe(1000 - 220 * (round + 1));

      const movements = await prisma.silverMovement.findMany({
        where: { branchId: b.branchId, reason: 'SALE' },
        orderBy: { id: 'asc' },
      });
      expect(movements.length, `round ${round}: movements count`).toBe((round + 1) * 2);

      const deltas = movements.map((m) => m.deltaGrams.toNumber());
      const sorted = [...deltas].sort((x, y) => x - y);
      expect(sorted, `round ${round}: accumulated deltas`).toEqual(
        Array.from({ length: round + 1 }, () => [-140, -80]).flat().sort((x, y) => x - y),
      );
    }

    // المبالغ في كل بيعة كالسليمة
    const sales = await prisma.sale.findMany({ where: { branchId: b.branchId }, orderBy: { id: 'asc' } });
    expect(sales).toHaveLength(6); // نهائيًا لدينا 3 جولات × بيعتين
    const price1 = 12.5 * 140;
    const price2 = 12.5 * 80;
    const notes = sales.filter((s) => s.note?.startsWith('same-branch'))
      .map((s) => ({ note: s.note, total: s.totalAmount.toNumber() }));
    for (const n of notes) {
      expect(n.total).toBe(n.note === 'same-branch #1' ? price1 : price2);
    }

    const payments = await prisma.payment.findMany({ where: { docType: 'SALE', branchId: b.branchId } });
    const paySum = payments.reduce((a, p) => a + p.amount.toNumber(), 0);
    expect(paySum).toBe(3 * (price1 + price2));
  });

  it('3 بيعات متزامنة بفروع مختلفة: كلها تنجح وأرصدة كل فرع تخصم وزنه فقط', async () => {
    const branches = await Promise.all([
      makeBranch(NAME(), 300),
      makeBranch(NAME(), 400),
      makeBranch(NAME(), 500),
    ]);
    for (const b of branches) {
      keep.branchId.push(b.branchId);
      keep.userId.push(b.cashierId);
    }

    // 3 بيعات متزامنة حقيقيًا، كل واحدة في فرع مستقل
    const payloads = [
      { w: 90, mth: 'CASH' as const },
      { w: 120, mth: 'CARD' as const },
      { w: 60, mth: 'WALLET' as const },
    ];
    const responses = await Promise.all(
      branches.map((b, i) => {
        const price = 12.5 * payloads[i].w;
        return ctx.api
          .post(`/api/branches/${b.branchId}/sales`)
          .set('Authorization', `Bearer ${b.cashierTok}`)
          .send({
            items: [{ itemName: `فرع-${i + 1}`, itemType: 'MEN', weightGrams: payloads[i].w, unitPrice: price, quantity: 1 }],
            payments: [{ paymentMethod: payloads[i].mth, amount: price }],
          });
      }),
    );

    responses.forEach((r, i) => {
      expect(r.status, `branch ${i + 1} status`).toBe(201);
      expect(r.body.sale.totalAmount).toBe(12.5 * payloads[i].w);
    });

    for (let i = 0; i < branches.length; i++) {
      const b = branches[i];
      const stock = await prisma.silverStock.findUniqueOrThrow({
        where: { branchId_type: { branchId: b.branchId, type: 'MEN' } },
      });
      const expected = [300, 400, 500][i] - payloads[i].w;
      expect(stock.currentGrams.toNumber(), `branch ${i + 1} stock`).toBe(expected);

      const movements = await prisma.silverMovement.findMany({ where: { branchId: b.branchId } });
      expect(movements, `branch ${i + 1} movements`).toHaveLength(1);
      expect(movements[0].deltaGrams.toNumber()).toBe(-payloads[i].w);
    }
  });
});