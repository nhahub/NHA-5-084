import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { completedAtRange, createdAtRange } from '../../lib/dateRange.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

const TYPE_BY_SLUG: Record<string, 'MEN' | 'WOMEN' | 'KASR'> = {
  men: 'MEN',
  women: 'WOMEN',
  'not-specific': 'KASR',
};

// مفتاح اليوم حسب توقيت الخادم (YYYY-MM-DD)
function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

type ProfitType = 'MEN' | 'WOMEN' | 'KASR';

const SOURCE_LABELS: Record<string, string> = { MEN: 'رجالي', WOMEN: 'حريمي', KASR: 'كسر', BULLION: 'سبائك' };
const EXPENSE_LABELS: Record<string, string> = {
  RENT: 'إيجار',
  ELECTRICITY: 'كهرباء',
  WATER: 'مية',
  CLEANING: 'منظفات',
  POLISHING: 'أدوات تلميع',
  DAILY: 'يومية',
  OTHER: 'أخرى',
};

type MovementKind =
  | 'SALE'
  | 'RESERVATION'
  | 'RETURN'
  | 'DELIVERY'
  | 'PURCHASE'
  | 'EXPENSE'
  | 'SUPPLIER_INVOICE'
  | 'SUPPLIER_PAYMENT'
  | 'MANUAL_SILVER';

const PAYMENT_METHOD_LABELS: Record<string, string> = { EGP: 'جنيه', USD: 'دولار', SILVER: 'فضة' };

interface Movement {
  kind: MovementKind;
  time: string;
  title: string;
  money?: number;
  silverDelta?: number;
  silverType?: 'MEN' | 'WOMEN' | 'KASR' | 'BULLION';
  user?: string;
  note?: string;
  meta?: string;
}

// التقرير المفصل للفرع خلال فترة: سجل زمني بكل حركة (مبيعات، تسليم، شراء كسر، مصروفات،
// فواتير موردين، تعديل يدوي للفضة، تحويلات، دفعات موردين بالفضة) + رصيد الفضة الحالي بالفرع
// + الربح الموحد ونسبته من قيمة المبيعات. اختيار الفترة (يومي/شهري/سنوي/رنج) يتم من العميل
// بحساب from/to وإرسالها هنا.
export async function getDetailedReport(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const range = createdAtRange(from, to);

  const [sales, returnedSales, deliveries, purchases, invoices, payments, silverLogs, expenses, silver, completedReservedItems] =
    await Promise.all([
      prisma.sale.findMany({
        where: { branchId, status: { not: 'RETURNED' }, ...range },
        include: {
          items: { select: { categoryType: true, returned: true, weightGrams: true, profit: true } },
          user: { select: { name: true } },
        },
      }),
      prisma.sale.findMany({
        where: { branchId, status: 'RETURNED', ...range },
        include: {
          items: { select: { categoryType: true, returned: true, weightGrams: true, profit: true } },
          user: { select: { name: true } },
        },
      }),
      prisma.scrapDelivery.findMany({
        where: { branchId, ...range },
        include: { user: { select: { name: true } } },
      }),
      prisma.scrapPurchase.findMany({
        where: { branchId, ...range },
        include: { items: { select: { refinedWeightGrams: true } }, user: { select: { name: true } } },
      }),
      prisma.supplierInvoice.findMany({
        where: { branchId, ...range },
        include: {
          items: { select: { weightGrams: true, systemType: { select: { name: true } } } },
          supplier: { select: { name: true } },
          user: { select: { name: true } },
        },
      }),
      prisma.supplierPayment.findMany({
        where: { invoice: { branchId }, ...range },
        include: {
          user: { select: { name: true } },
          invoice: { select: { supplier: { select: { name: true } } } },
        },
      }),
      prisma.silverLog.findMany({
        where: {
          branchId,
          reason: 'MANUAL',
          ...range,
        },
        include: { user: { select: { name: true } } },
      }),
      prisma.expense.findMany({
        where: { branchId, ...range },
        include: { user: { select: { name: true } } },
      }),
      prisma.branchSilver.findUnique({ where: { branchId } }),
      prisma.saleItem.findMany({
        where: {
          returned: false,
          sale: { branchId, wasReserved: true, status: 'COMPLETE', ...completedAtRange(from, to) },
        },
      }),
    ]);

  const movements: Movement[] = [];

  for (const s of sales) {
    const sold = s.items.filter((i) => i.categoryType === 'ITEM' && !i.returned);
    const grams = round3(sold.reduce((a, i) => a + i.weightGrams.toNumber(), 0));
    if (s.status === 'RESERVED') {
      movements.push({
        kind: 'RESERVATION',
        time: s.createdAt.toISOString(),
        title: `حجز #${s.id}`,
        money: s.total.toNumber(),
        silverDelta: grams > 0 ? -grams : undefined,
        user: s.user?.name,
        note: s.note ?? undefined,
        meta: `${s.customerName ?? '—'} · ${sold.length} قطعة`,
      });
      continue;
    }
    movements.push({
      kind: 'SALE',
      time: s.createdAt.toISOString(),
      title: `بيعة #${s.id}`,
      money: s.total.toNumber(),
      silverDelta: grams > 0 ? -grams : undefined,
      user: s.user?.name,
      note: s.note ?? undefined,
      meta: `${s.status === 'RESERVED' ? 'محجوزة' : 'مكتملة'} · ${sold.length} قطعة`,
    });
  }

  for (const s of returnedSales) {
    const sold = s.items.filter((i) => i.categoryType === 'ITEM');
    const grams = round3(sold.reduce((a, i) => a + i.weightGrams.toNumber(), 0));
    movements.push({
      kind: 'RETURN',
      time: s.returnedAt?.toISOString() ?? s.createdAt.toISOString(),
      title: `مرتجع بيع #${s.id}`,
      money: -s.total.toNumber(),
      silverDelta: grams > 0 ? grams : undefined,
      user: s.user?.name,
      note: s.returnReason ?? s.note ?? undefined,
      meta: `${sold.length} قطعة`,
    });
  }

  for (const d of deliveries) {
    movements.push({
      kind: 'DELIVERY',
      time: d.createdAt.toISOString(),
      title: `تسليم كسر #${d.id}`,
      money: d.total.toNumber(),
      silverDelta: -d.weightGrams.toNumber(),
      silverType: d.sourceType as 'MEN' | 'WOMEN' | 'KASR',
      user: d.user?.name,
      note: d.note ?? undefined,
      meta: `${SOURCE_LABELS[d.sourceType] ?? d.sourceType} · ربح ${round2(d.profit.toNumber())} ج.م`,
    });
  }

  for (const p of purchases) {
    const grams = round3(p.items.reduce((a, i) => a + i.refinedWeightGrams.toNumber(), 0));
    movements.push({
      kind: 'PURCHASE',
      time: p.createdAt.toISOString(),
      title: `شراء كسر #${p.id}`,
      money: -p.total.toNumber(),
      silverDelta: grams,
      silverType: 'KASR',
      user: p.user?.name,
      note: p.note ?? undefined,
      meta: `${p.items.length} قطعة`,
    });
  }

  for (const inv of invoices) {
    const grams = round3(inv.items.reduce((a, i) => a + i.weightGrams.toNumber(), 0));
    const breakdown = inv.items
      .map((i) => `${i.systemType?.name ?? ''} ${i.weightGrams.toNumber()} جم`)
      .filter(Boolean)
      .join(' + ');
    movements.push({
      kind: 'SUPPLIER_INVOICE',
      time: inv.createdAt.toISOString(),
      title: `فاتورة مورد #${inv.id}`,
      money: -inv.paidAmount.toNumber(),
      silverDelta: grams,
      user: inv.user?.name,
      note: inv.note ?? undefined,
      meta: `${inv.supplier?.name ?? ''}${breakdown ? ` · ${breakdown}` : ''}`,
    });
  }

  for (const p of payments) {
    const isSilver = p.method === 'SILVER';
    movements.push({
      kind: 'SUPPLIER_PAYMENT',
      time: p.createdAt.toISOString(),
      title: `دفعة مورد #${p.invoiceId}`,
      money: p.egpValue.toNumber(),
      silverDelta: isSilver ? -p.amount.toNumber() : undefined,
      silverType: isSilver ? (p.silverType ?? 'KASR') : undefined,
      user: p.user?.name,
      note: p.note ?? undefined,
      meta: `${p.invoice.supplier?.name ?? ''} · ${PAYMENT_METHOD_LABELS[p.method] ?? p.method}${
        isSilver ? ` (${SOURCE_LABELS[p.silverType ?? 'KASR'] ?? p.silverType})` : ''
      }`,
    });
  }

  for (const log of silverLogs) {
    movements.push({
      kind: 'MANUAL_SILVER',
      time: log.createdAt.toISOString(),
      title: 'تعديل يدوي للفضة',
      silverDelta: log.deltaGrams.toNumber(),
      silverType: log.type,
      user: log.user?.name,
      note: log.note ?? undefined,
    });
  }

  for (const e of expenses) {
    movements.push({
      kind: 'EXPENSE',
      time: e.createdAt.toISOString(),
      title: `مصروف (${EXPENSE_LABELS[e.category] ?? e.category})`,
      money: -e.amount.toNumber(),
      user: e.user?.name,
      note: e.note ?? undefined,
    });
  }

  movements.sort((a, b) => a.time.localeCompare(b.time));

  const salesMoney = round2(sales.reduce((a, s) => a + s.total.toNumber(), 0));
  const deliveriesMoney = round2(deliveries.reduce((a, d) => a + d.total.toNumber(), 0));
  const deliveriesProfit = round2(deliveries.reduce((a, d) => a + d.profit.toNumber(), 0));
  const purchasesMoney = round2(purchases.reduce((a, p) => a + p.total.toNumber(), 0));
  const expensesMoney = round2(expenses.reduce((a, e) => a + e.amount.toNumber(), 0));
  const supplierPaid = round2(invoices.reduce((a, i) => a + i.paidAmount.toNumber(), 0));
  const supplierSilverGrams = round3(
    invoices.reduce((a, i) => a + i.items.reduce((x, it) => x + it.weightGrams.toNumber(), 0), 0),
  );
  const manualLogs = silverLogs.filter((l) => l.reason === 'MANUAL');
  const manualSilverGrams = round3(manualLogs.reduce((a, l) => a + l.deltaGrams.toNumber(), 0));

  const saleProfit = round2(
    sales
      .filter((s) => s.status !== 'RESERVED' && !s.wasReserved)
      .reduce(
        (a, s) =>
          a +
          s.items
            .filter((i) => !i.returned)
            .reduce((x, i) => x + i.profit.toNumber(), 0),
        0,
      ) +
      completedReservedItems.reduce((a, i) => a + i.profit.toNumber(), 0),
  );
  // المصروفات تُخصم من الربح (وليس من المبيعات)
  const profit = round2(saleProfit + deliveriesProfit - expensesMoney);
  const profitRate = salesMoney > 0 ? round2((profit / salesMoney) * 100) : 0;

  const men = silver?.menGrams.toNumber() ?? 0;
  const women = silver?.womenGrams.toNumber() ?? 0;
  const kasr = silver?.kasrGrams.toNumber() ?? 0;
  const bullion = silver?.bullionGrams.toNumber() ?? 0;

  res.json({
    range: { from: from ?? null, to: to ?? null },
    silver: {
      menGrams: men,
      womenGrams: women,
      kasrGrams: kasr,
      bullionGrams: bullion,
      totalGrams: round3(men + women + kasr + bullion),
    },
    totals: {
      salesMoney,
      salesCount: sales.length,
      deliveriesMoney,
      deliveriesCount: deliveries.length,
      deliveriesProfit,
      purchasesMoney,
      purchasesCount: purchases.length,
      expensesMoney,
      expensesCount: expenses.length,
      supplierPaid,
      supplierCount: invoices.length,
      supplierSilverGrams,
      manualSilverGrams,
      manualCount: manualLogs.length,
      profit,
      profitRate,
    },
    movements,
  });
}

// تقرير الربح الموحد للفرع خلال فترة: ربح البيع للعميل (سعر البيع − متوسط سعر الشراء)
// لكل نوع (رجالي/حريمي/كسر) + ربح تسليم الكسر، مجمّعاً وموزعاً على الأيام.
// قابل للفلترة بالنوع: all | MEN | WOMEN | KASR.
export async function getProfit(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const type = (req.query.type as string | undefined) ?? 'all';
  const range = createdAtRange(from, to);

  const [saleItems, reservedItems, deliveries] = await Promise.all([
    prisma.saleItem.findMany({
      where: {
        categoryType: 'ITEM',
        returned: false,
        sale: {
          branchId,
          status: 'COMPLETE',
          wasReserved: false,
          ...(range.createdAt ? { createdAt: range.createdAt } : {}),
        },
      },
      select: {
        profit: true,
        systemType: { select: { slug: true } },
        sale: { select: { createdAt: true } },
      },
    }),
    prisma.saleItem.findMany({
      where: {
        categoryType: 'ITEM',
        returned: false,
        sale: {
          branchId,
          wasReserved: true,
          status: 'COMPLETE',
          ...completedAtRange(from, to),
        },
      },
      select: {
        profit: true,
        systemType: { select: { slug: true } },
        sale: { select: { completedAt: true } },
      },
    }),
    prisma.scrapDelivery.findMany({
      where: { branchId, ...range },
      select: { profit: true, sourceType: true, createdAt: true },
    }),
  ]);

  const byType: Record<ProfitType, number> = { MEN: 0, WOMEN: 0, KASR: 0 };
  const dailyMap = new Map<string, Record<ProfitType, number>>();

  function addProfit(date: Date, t: ProfitType, profit: number) {
    byType[t] = round2(byType[t] + profit);
    const key = dayKey(date);
    let row = dailyMap.get(key);
    if (!row) {
      row = { MEN: 0, WOMEN: 0, KASR: 0 };
      dailyMap.set(key, row);
    }
    row[t] = round2(row[t] + profit);
  }

  for (const it of saleItems) {
    const t = TYPE_BY_SLUG[it.systemType?.slug ?? ''];
    if (!t) continue;
    addProfit(it.sale.createdAt, t, it.profit.toNumber());
  }
  for (const it of reservedItems) {
    const t = TYPE_BY_SLUG[it.systemType?.slug ?? ''];
    if (!t || !it.sale.completedAt) continue;
    addProfit(it.sale.completedAt, t, it.profit.toNumber());
  }
  for (const d of deliveries) {
    addProfit(d.createdAt, d.sourceType as ProfitType, d.profit.toNumber());
  }

  const daily = [...dailyMap.entries()]
    .map(([date, types]) => ({
      date,
      MEN: types.MEN,
      WOMEN: types.WOMEN,
      KASR: types.KASR,
      total: round2(types.MEN + types.WOMEN + types.KASR),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const isAll = type === 'all';
  const totalProfit = isAll
    ? round2(byType.MEN + byType.WOMEN + byType.KASR)
    : round2(byType[type as ProfitType] ?? 0);

  res.json({ totalProfit, byType, type: isAll ? 'all' : (type as ProfitType), daily });
}

// Daily sales summary for a branch over a date range:
// net = sales + scrap deliveries − scrap purchases − expenses
export async function getSummary(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const where = { branchId, ...createdAtRange(from, to) };
  const completedAtRange: { gte?: Date; lte?: Date } = {};
  if (from) completedAtRange.gte = new Date(from);
  if (to) completedAtRange.lte = new Date(to);

  const [normalSales, reservedSales, completedDeposits, completedBalances, deliveries, purchases, expenses] =
    await Promise.all([
      prisma.sale.aggregate({
        where: { ...where, status: 'COMPLETE', wasReserved: false },
        _sum: { total: true },
        _count: true,
      }),
      prisma.sale.aggregate({
        where: { ...where, status: 'RESERVED' },
        _sum: { paidAmount: true },
        _count: true,
      }),
      prisma.sale.aggregate({
        where: { ...where, status: 'COMPLETE', wasReserved: true },
        _sum: { depositAmount: true },
        _count: true,
      }),
      prisma.sale.aggregate({
        where: {
          branchId,
          wasReserved: true,
          status: 'COMPLETE',
          completedAt: Object.keys(completedAtRange).length ? completedAtRange : undefined,
        },
        _sum: { total: true, depositAmount: true },
        _count: true,
      }),
      prisma.scrapDelivery.aggregate({ where, _sum: { total: true }, _count: true }),
      prisma.scrapPurchase.aggregate({ where, _sum: { total: true }, _count: true }),
      prisma.expense.aggregate({ where, _sum: { amount: true }, _count: true }),
    ]);

  const toNum = (d?: Prisma.Decimal | null): number => (d ? d.toNumber() : 0);
  const normalTotal = round2(toNum(normalSales._sum.total));
  const reservedDeposits = round2(toNum(reservedSales._sum.paidAmount));
  const completedDepositsTotal = round2(toNum(completedDeposits._sum.depositAmount));
  const balancesTotal = round2(
    toNum(completedBalances._sum.total) - toNum(completedBalances._sum.depositAmount),
  );
  const salesTotal = round2(normalTotal + reservedDeposits + completedDepositsTotal + balancesTotal);
  const salesCount =
    normalSales._count + reservedSales._count + completedDeposits._count + completedBalances._count;
  const deliveriesTotal = round2(toNum(deliveries._sum.total));
  const purchasesTotal = round2(toNum(purchases._sum.total));
  const expensesTotal = round2(toNum(expenses._sum.amount));
  const net = round2(salesTotal + deliveriesTotal - purchasesTotal - expensesTotal);

  res.json({
    sales: { total: salesTotal, count: salesCount },
    deliveries: { total: deliveriesTotal, count: deliveries._count },
    purchases: { total: purchasesTotal, count: purchases._count },
    expenses: { total: expensesTotal, count: expenses._count },
    net,
  });
}