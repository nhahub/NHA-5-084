import type { Request, Response } from 'express';
import { Prisma, SilverType } from '../../lib/prisma.js';
import { prisma } from '../../lib/prisma.js';
import { rangeOf } from '../../lib/dateRange.js';
import { round2, round3 } from '../../lib/silver.js';

function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

const EXPENSE_TYPE_LABELS: Record<string, string> = {
  RENT: 'إيجار',
  ELECTRICITY: 'كهرباء',
  WATER: 'مية',
  CLEANING: 'منظفات',
  POLISHING: 'أدوات تلميع',
  DAILY: 'يومية',
  OTHER: 'أخرى',
};

// ═════════════════ ملخص الفترة — صافي وربح لحظي ═════════════════
// صافي = مبيعات + تسليم كسر − شراء كسر − مصروفات
// الربح = Σ أرباح أسطر المبيعات + Σ أرباح التسليم − المصروفات  (يُحسب عند الطلب)
export async function getSummary(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;

  const dateRange = rangeOf(from, to);
  const hasRange = Object.keys(dateRange).length > 0;

  const saleWhere: Prisma.SaleWhereInput = {
    branchId,
    status: 'COMPLETED',
    ...(hasRange ? { saleDate: dateRange } : {}),
  };
  const expenseWhere: Prisma.ExpenseWhereInput = {
    branchId,
    ...(hasRange ? { occurredAt: dateRange } : {}),
  };

  const [salesAgg, deliveriesAgg, purchasesAgg, expensesAgg, returnsCount, saleItems] = await Promise.all([
    prisma.sale.aggregate({
      where: saleWhere,
      _sum: { totalAmount: true },
      _count: true,
    }),
    prisma.scrapDelivery.aggregate({
      where: { branchId, ...(hasRange ? { createdAt: dateRange } : {}) },
      _sum: { total: true, profit: true },
      _count: true,
    }),
    prisma.scrapPurchase.aggregate({
      where: { branchId, ...(hasRange ? { createdAt: dateRange } : {}) },
      _sum: { total: true },
      _count: true,
    }),
    prisma.expense.aggregate({ where: expenseWhere, _sum: { amount: true }, _count: true }),
    prisma.saleReturn.count({ where: { sale: saleWhere } }),
    // أرباح لحظية من الأسطر المخزنة
    prisma.saleItem.findMany({
      where: { sale: saleWhere, returned: false },
      select: { profit: true },
    }),
  ]);

  const n = (d?: Prisma.Decimal | null) => (d ? d.toNumber() : 0);
  const salesTotal = round2(n(salesAgg._sum?.totalAmount));
  const salesCount = salesAgg._count ?? 0;
  const deliveriesTotal = round2(n(deliveriesAgg._sum?.total));
  const deliveriesProfit = round2(n(deliveriesAgg._sum?.profit));
  const purchasesTotal = round2(n(purchasesAgg._sum?.total));
  const expensesTotal = round2(n(expensesAgg._sum?.amount));
  const expensesCount = expensesAgg._count ?? 0;
  const lineProfits = round2(saleItems.reduce((a, i) => a + i.profit.toNumber(), 0));

  const profit = round2(lineProfits + deliveriesProfit - expensesTotal);
  const net = round2(salesTotal + deliveriesTotal - purchasesTotal - expensesTotal);

  res.json({
    sales: { total: salesTotal, count: salesCount },
    deliveries: {
      total: deliveriesTotal,
      count: deliveriesAgg._count ?? 0,
      profit: deliveriesProfit,
    },
    purchases: { total: purchasesTotal, count: purchasesAgg._count ?? 0 },
    expenses: { total: expensesTotal, count: expensesCount },
    returns: { count: returnsCount },
    profit,
    profitRate: salesTotal > 0 ? round2((profit / salesTotal) * 100) : 0,
    net,
  });
}

// ═════════════════ الربح والإيراد لكل صنف + التوزيع اليومي ═════════════════

export async function getRevenueByCategory(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const dateRange = rangeOf(from, to);
  const hasRange = Object.keys(dateRange).length > 0;

  const saleWhere: Prisma.SaleWhereInput = {
    branchId,
    status: 'COMPLETED',
    ...(hasRange ? { saleDate: dateRange } : {}),
  };

  const [saleItems, deliveries, expenses] = await Promise.all([
    prisma.saleItem.findMany({
      where: { sale: saleWhere, returned: false },
      select: {
        profit: true,
        itemType: true,
        sale: { select: { saleDate: true } },
      },
    }),
    prisma.scrapDelivery.findMany({
      where: { branchId, ...(hasRange ? { createdAt: dateRange } : {}) },
      select: { profit: true, createdAt: true },
    }),
    prisma.expense.findMany({
      where: { branchId, ...(hasRange ? { occurredAt: dateRange } : {}) },
      select: { amount: true, occurredAt: true },
    }),
  ]);

  // توزيع ربح المبيعات على نوع الفضة (رجالي / حريمي / كسر / سبائك) حسب itemType
  type ProfitType = 'MEN' | 'WOMEN' | 'KASR' | 'BULLION' | 'WORKSHOP';
  const typeOfItem = (itemType: SilverType | null): ProfitType => {
    switch (itemType) {
      case SilverType.MEN:
        return 'MEN';
      case SilverType.WOMEN:
        return 'WOMEN';
      case SilverType.SCRAP:
        return 'KASR';
      case SilverType.BULLION:
        return 'BULLION';
      default:
        return 'WORKSHOP';
    }
  };

  const byType: Record<ProfitType, number> = { MEN: 0, WOMEN: 0, KASR: 0, BULLION: 0, WORKSHOP: 0 };
  const dailyMap = new Map<
    string,
    { MEN: number; WOMEN: number; KASR: number; BULLION: number; WORKSHOP: number; total: number }
  >();

  const bump = (key: string, type: ProfitType | null, profit: number) => {
    const cur = dailyMap.get(key) ?? { MEN: 0, WOMEN: 0, KASR: 0, BULLION: 0, WORKSHOP: 0, total: 0 };
    cur.total = round2(cur.total + profit);
    if (type) {
      byType[type] = round2(byType[type] + profit);
      cur[type] = round2(cur[type] + profit);
    }
    dailyMap.set(key, cur);
  };

  for (const si of saleItems) {
    bump(dayKey(si.sale.saleDate), typeOfItem(si.itemType), si.profit.toNumber());
  }

  // تسليم الكسر للتجار يُضاف إلى صنف "كسر" وإلى الإجمالي
  for (const d of deliveries) {
    bump(dayKey(d.createdAt), 'KASR', d.profit.toNumber());
  }

  // المصروفات تُخصم من ربح الفترة (من الإجمالي واليومي فقط، دون توزيع على نوع معيّن)
  for (const e of expenses) {
    bump(dayKey(e.occurredAt), null, -e.amount.toNumber());
  }

  const expensesTotal = round2(expenses.reduce((a, e) => a + e.amount.toNumber(), 0));
  const totalProfit = round2([...dailyMap.values()].reduce((a, d) => a + d.total, 0));

  res.json({
    totalProfit,
    byType,
    expenses: { total: expensesTotal, count: expenses.length },
    type: 'all',
    daily: [...dailyMap.entries()]
      .map(([date, v]) => ({ date, ...v }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  });
}

// ═════════════════ السجل الموحّد + إغلاق الوردية ═════════════════

type MovementKind =
  | 'SALE'
  | 'RESERVATION'
  | 'RETURN'
  | 'EXPENSE'
  | 'PURCHASE'
  | 'DELIVERY'
  | 'SUPPLIER_INVOICE'
  | 'SUPPLIER_PAYMENT'
  | 'MANUAL_SILVER';

interface Movement {
  kind: MovementKind;
  time: string;
  title: string;
  money?: number;
  silverDelta?: number;
  silverType?: SilverType;
  user?: string;
  note?: string;
  meta?: string;
  payments?: Array<{ method: string; amount: number }>;
}

export async function getDetailedReport(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;

  const dateRange = rangeOf(from, to);
  const hasRange = Object.keys(dateRange).length > 0;

  const saleWhere: Prisma.SaleWhereInput = {
    branchId,
    status: 'COMPLETED',
    ...(hasRange ? { saleDate: dateRange } : {}),
  };

  const [sales, returns, deliveries, purchases, expenses, invoices, silverMvts, silverStocks, bullionStock, paymentGroups, purchasePayments] =
    await Promise.all([
      prisma.sale.findMany({
        where: saleWhere,
        include: {
          cashier: { select: { name: true } },
          payments: true,
          saleItems: { select: { profit: true, weightGrams: true, itemType: true, returned: true } },
        },
      }),
      prisma.saleReturn.findMany({
        where: {
          sale: { branchId },
          ...(hasRange ? { returnedAt: dateRange } : {}),
        },
        include: { sale: { include: { cashier: { select: { name: true } } } } },
      }),
      prisma.scrapDelivery.findMany({
        where: { branchId, ...(hasRange ? { createdAt: dateRange } : {}) },
      }),
      prisma.scrapPurchase.findMany({
        where: { branchId, ...(hasRange ? { createdAt: dateRange } : {}) },
        include: { items: { select: { refinedWeightGrams: true } } },
      }),
      prisma.expense.findMany({
        where: { branchId, ...(hasRange ? { occurredAt: dateRange } : {}) },
      }),
      prisma.supplierInvoice.findMany({
        where: { branchId, ...(hasRange ? { createdAt: dateRange } : {}) },
        include: {
          supplier: { select: { name: true } },
          items: { select: { weightGrams: true, silverType: true } },
          payments: { select: { egpValue: true, method: true, amount: true } },
        },
      }),
      prisma.silverMovement.findMany({
        where: { branchId, ...(hasRange ? { createdAt: dateRange } : {}) },
      }),
      prisma.silverStock.findMany({ where: { branchId } }),
      prisma.branchBullion.findMany({ where: { branchId } }),
      // إغلاق الوردية: دفتر موحّد — استعلامان فقط
      prisma.payment.groupBy({
        by: ['method'],
        where: {
          branchId,
          docType: { in: ['SALE', 'SCRAP_DELIVERY'] },
          ...(hasRange ? { createdAt: dateRange } : {}),
        },
        _sum: { amount: true },
      }),
      prisma.payment.groupBy({
        by: ['method'],
        where: {
          branchId,
          docType: 'SCRAP_PURCHASE',
          ...(hasRange ? { createdAt: dateRange } : {}),
        },
        _sum: { amount: true },
      }),
    ]);

  const movements: Movement[] = [];

  for (const s of sales) {
    const grams = round2(
      s.saleItems.reduce((a, i) => a + (i.itemType && i.weightGrams ? i.weightGrams.toNumber() : 0), 0),
    );
    movements.push({
      kind: 'SALE',
      time: s.saleDate.toISOString(),
      title: `بيعة #${s.id}`,
      money: s.totalAmount.toNumber(),
      user: s.cashier?.name,
      note: s.note ?? undefined,
      meta: `${s.saleItems.length} صنف${grams > 0 ? ` · ${grams} جم` : ''}`,
      payments: s.payments.map((p) => ({ method: p.method, amount: p.amount.toNumber() })),
    });
  }

  for (const r of returns) {
    movements.push({
      kind: 'RETURN',
      time: r.returnedAt.toISOString(),
      title: `مرتجع بيع #${r.saleId}`,
      user: r.sale.cashier?.name,
      note: r.reason,
    });
  }

  for (const d of deliveries) {
    movements.push({
      kind: 'DELIVERY',
      time: d.createdAt.toISOString(),
      title: `تسليم كسر #${d.id}`,
      money: d.total.toNumber(),
      silverDelta: -d.weightGrams.toNumber(),
      silverType: d.sourceType,
      note: d.note ?? undefined,
      meta: `ربح ${round2(d.profit.toNumber())} ج.م · متوسط ${round2(d.avgCostPerGram.toNumber())}`,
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
      silverType: SilverType.SCRAP,
      note: p.note ?? undefined,
      meta: `${p.items.length} قطعة`,
    });
  }

  for (const e of expenses) {
    movements.push({
      kind: 'EXPENSE',
      time: e.occurredAt.toISOString(),
      title: `مصروف (${EXPENSE_TYPE_LABELS[e.type] ?? e.type})`,
      money: -e.amount.toNumber(),
      note: e.note ?? undefined,
    });
  }

  for (const inv of invoices) {
    const gramsIn = round3(inv.items.reduce((a, i) => a + i.weightGrams.toNumber(), 0));
    const paidEgp = round2(inv.payments.reduce((a, p) => a + p.egpValue.toNumber(), 0));
    movements.push({
      kind: 'SUPPLIER_INVOICE',
      time: inv.createdAt.toISOString(),
      title: `فاتورة مورد #${inv.id}`,
      money: -paidEgp,
      silverDelta: gramsIn,
      note: inv.note ?? undefined,
      meta: `${inv.supplier.name} · ${inv.items.map((i) => `${i.silverType} ${round2(i.weightGrams.toNumber())}جم`).join(' + ')}`,
    });
  }

  // حركات الفضة (يدوي/تحويلات/تحويل كسر) تُدرج ضمن السجل الزمني
  for (const mv of silverMvts) {
    if (mv.reason === 'SALE' || mv.reason === 'SALE_RETURN' || mv.reason === 'SCRAP_IN' || mv.reason === 'DELIVERY_OUT') continue; // مغطاة بمستنداتها
    movements.push({
      kind: 'MANUAL_SILVER',
      time: mv.createdAt.toISOString(),
      title: `حركة فضة (${mv.reason})`,
      silverDelta: mv.deltaGrams.toNumber(),
      silverType: mv.type,
      note: mv.note ?? undefined,
    });
  }

  movements.sort((a, b) => a.time.localeCompare(b.time));

  const salesMoney = round2(sales.reduce((a, s) => a + s.totalAmount.toNumber(), 0));
  const lineProfits = round2(
    sales.reduce((a, s) => a + s.saleItems.filter((i) => !i.returned).reduce((x, i) => x + i.profit.toNumber(), 0), 0),
  );
  const deliveriesProfit = round2(deliveries.reduce((a, d) => a + d.profit.toNumber(), 0));
  const deliveriesMoney = round2(deliveries.reduce((a, d) => a + d.total.toNumber(), 0));
  const purchasesMoney = round2(purchases.reduce((a, p) => a + p.total.toNumber(), 0));
  const expensesMoney = round2(expenses.reduce((a, e) => a + e.amount.toNumber(), 0));
  const profit = round2(lineProfits + deliveriesProfit - expensesMoney);

  // إغلاق الوردية حسب الطريقة (وارد − صادر)
  const cashByMethod: Record<string, number> = {};
  for (const g of paymentGroups) {
    cashByMethod[g.method] = round2(g._sum?.amount?.toNumber() ?? 0);
  }
  for (const g of purchasePayments) {
    cashByMethod[g.method] = round2((cashByMethod[g.method] ?? 0) - (g._sum?.amount?.toNumber() ?? 0));
  }

  // رصيد الفضة الحالي بالفرع (بشكل يتوافق مع الواجهة)
  const silverByType: Record<string, number> = {
    MEN: 0,
    WOMEN: 0,
    SCRAP: 0,
    BULLION: 0,
  };
  let totalGrams = 0;
  for (const st of silverStocks) {
    const g = st.currentGrams.toNumber();
    if (st.type === 'BULLION') continue; // رصيد السبائك يُحسب من مخزون السبائك الحقيقي
    silverByType[st.type] = round2(g);
    totalGrams = round2(totalGrams + g);
  }
  // السبائك تُخزّن في BranchBullion (عدد × وزن) وليس SilverStock — نعرض المحيَّف بالعيار 999
  const bullionRefined = round2(
    bullionStock.reduce((acc, b) => acc + ((b.count * b.weightPerBullion.toNumber()) * 999) / 925, 0),
  );
  silverByType.BULLION = bullionRefined;
  totalGrams = round2(totalGrams + bullionRefined);
  const silver = {
    menGrams: silverByType.MEN ?? 0,
    womenGrams: silverByType.WOMEN ?? 0,
    kasrGrams: silverByType.SCRAP ?? 0,
    bullionGrams: silverByType.BULLION ?? 0,
    totalGrams,
  };

  const profitRate = salesMoney > 0 ? round2((profit / salesMoney) * 100) : 0;

  // مدفوعات المورد خلال الفترة (بالمكافئ الجنيهي: EGP + USD/SILVER عبر egpValue)
  const supplierPaid = round2(
    invoices.reduce((a, inv) => a + inv.payments.reduce((x, p) => x + p.egpValue.toNumber(), 0), 0),
  );
  // الحركات اليدوية (تسويات/تحويلات/تحويل كسر) — تُفلتر مرة واحدة لاستخدام العدّاد والمجموع
  const manualMvts = silverMvts.filter((m) => !['SALE', 'SALE_RETURN', 'SCRAP_IN', 'DELIVERY_OUT'].includes(m.reason));

  res.json({
    range: { from: from ?? null, to: to ?? null },
    silver,
    totals: {
      salesMoney,
      salesCount: sales.length,
      returnsCount: returns.length,
      deliveriesMoney,
      deliveriesCount: deliveries.length,
      deliveriesProfit,
      purchasesMoney,
      purchasesCount: purchases.length,
      expensesMoney,
      expensesCount: expenses.length,
      supplierPaid,
      supplierCount: invoices.length,
      supplierSilverGrams: round2(invoices.reduce((a, i) => a + i.items.reduce((x, ii) => x + ii.weightGrams.toNumber(), 0), 0)),
      manualSilverGrams: round2(manualMvts.reduce((a, m) => a + m.deltaGrams.toNumber(), 0)),
      manualCount: manualMvts.length,
      profit,
      profitRate,
      net: round2(salesMoney + deliveriesMoney - purchasesMoney - expensesMoney),
    },
    dayClose: { byMethod: cashByMethod },
    silverStocks: silverStocks.map((s) => ({
      type: s.type,
      currentGrams: s.currentGrams.toNumber(),
      minStockGrams: s.minStockGrams.toNumber(),
      low: s.currentGrams.lessThan(s.minStockGrams),
    })),
    movements,
  });
}