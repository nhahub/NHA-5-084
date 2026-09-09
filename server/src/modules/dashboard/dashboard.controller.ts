import type { Request, Response } from 'express';
import { Prisma } from '../../lib/prisma.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { rangeOf } from '../../lib/dateRange.js';
import { round2, round3 } from '../../lib/silver.js';

const EXPENSE_LABELS: Record<string, string> = {
  RENT: 'إيجار',
  ELECTRICITY: 'كهرباء',
  WATER: 'مية',
  CLEANING: 'منظفات',
  POLISHING: 'أدوات تلميع',
  DAILY: 'يومية',
  OTHER: 'أخرى',
};

interface Activity {
  kind:
    | 'SALE'
    | 'RETURN'
    | 'EXPENSE'
    | 'SCRAP_IN'
    | 'DELIVERY'
    | 'SUPPLIER_INVOICE'
    | 'SILVER';
  title: string;
  branch: string;
  user?: string;
  money?: number;
  silverDelta?: number;
  time: string;
}

interface BranchRow {
  id: number;
  name: string;
  sales: number;
  salesCount: number;
  lineProfit: number;
  expenses: number;
  expensesCount: number;
  returnsCount: number;
  purchases: number;
  purchasesCount: number;
  deliveries: number;
  deliveriesCount: number;
  deliveryProfit: number;
  gramsSold: number;
}

export async function getDashboardSummary(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.query.branchId) || undefined;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;

  const isAdmin = req.user!.role === 'ADMIN';
  let branches = await prisma.branch.findMany({
    where: isAdmin ? undefined : { users: { some: { id: req.user!.id } } },
    orderBy: { id: 'asc' },
  });

  if (branchId) {
    if (!branches.some((b) => b.id === branchId)) throw new AppError(403, 'لا تملك صلاحية الوصول لهذا الفرع');
    branches = branches.filter((b) => b.id === branchId);
  }

  const emptyShape = () =>
    res.json({
      range: { from: from ?? null, to: to ?? null },
      kpis: {
        sales: 0, salesCount: 0, profit: 0, profitRate: 0,
        expenses: 0, expensesCount: 0,
        purchases: 0, purchasesCount: 0,
        deliveries: 0, deliveriesCount: 0,
        gramsSold: 0, returnsCount: 0, net: 0,
      },
      byBranch: [],
      topItems: [],
      topSold: [],
      silverOps: {
        kasrBuy: { grams: 0, money: 0, avg: null },
        delivery: { grams: 0, money: 0, avg: null, profit: 0 },
        sales: { grams: 0, money: 0, avg: null, profit: 0 },
        supplierMen: { grams: 0, money: 0, avg: null },
        supplierWomen: { grams: 0, money: 0, avg: null },
        logs: 0,
      },
      suppliers: [],
      recent: [],
      insights: [],
    });
  if (branches.length === 0) {
    emptyShape();
    return;
  }

  const ids = branches.map((b) => b.id);
  const dateRange = rangeOf(from, to);
  const hasRange = Object.keys(dateRange).length > 0;

  const saleWhere: Prisma.SaleWhereInput = {
    branchId: { in: ids },
    status: 'COMPLETED',
    ...(hasRange ? { saleDate: dateRange } : {}),
  };
  const docRange = hasRange ? { createdAt: dateRange } : {};
  const expenseRange = hasRange ? { occurredAt: dateRange } : {};

  // ── تجميعات موازية ──
  const [salesByBranch, expenseByBranch, deliveries, purchases, invoices, movementCount] =
    await Promise.all([
      prisma.sale.groupBy({
        by: ['branchId'],
        where: saleWhere,
        _sum: { totalAmount: true },
        _count: true,
      }),
      prisma.expense.groupBy({
        by: ['branchId'],
        where: { branchId: { in: ids }, ...expenseRange },
        _sum: { amount: true },
        _count: true,
      }),
      // أسطر المبيعات: ربح + جرامات لحظية
      prisma.scrapDelivery.findMany({
        where: { branchId: { in: ids }, ...docRange },
        select: { branchId: true, total: true, profit: true, weightGrams: true, pricePerGram: true, createdAt: true, note: true, id: true },
      }),
      prisma.scrapPurchase.findMany({
        where: { branchId: { in: ids }, ...docRange },
        select: { branchId: true, total: true, createdAt: true, id: true, items: { select: { refinedWeightGrams: true } } },
      }),
      prisma.supplierInvoice.findMany({
        where: { branchId: { in: ids }, ...docRange },
        select: {
          id: true, branchId: true, createdAt: true,
          advanceAmount: true,
          supplier: { select: { id: true, name: true } },
          items: { select: { weightGrams: true, price: true, silverType: true } },
          payments: { select: { method: true, amount: true, egpValue: true, isAdvance: true } },
          advances: { select: { method: true, amount: true, egpValue: true } },
        },
      }),
      prisma.silverMovement.count({ where: { branchId: { in: ids }, ...docRange } }),
    ]);

  const rows = new Map<number, BranchRow>();
  for (const b of branches) {
    rows.set(b.id, {
      id: b.id, name: b.name,
      sales: 0, salesCount: 0, lineProfit: 0,
      expenses: 0, expensesCount: 0, returnsCount: 0,
      purchases: 0, purchasesCount: 0,
      deliveries: 0, deliveriesCount: 0, deliveryProfit: 0,
      gramsSold: 0,
    });
  }

  for (const g of salesByBranch) {
    const r = rows.get(g.branchId);
    if (!r) continue;
    r.sales += g._sum?.totalAmount?.toNumber() ?? 0;
    r.salesCount += g._count ?? 0;
  }
  for (const g of expenseByBranch) {
    const r = rows.get(g.branchId);
    if (!r) continue;
    r.expenses += g._sum?.amount?.toNumber() ?? 0;
    r.expensesCount += g._count ?? 0;
  }

  // أسطر المبيعات لكل فرع (ربح + جرامات) — استخدم فروق الأسعار من أسطر البيع
  const lines = await prisma.saleItem.findMany({
    where: { sale: saleWhere, returned: false },
    select: {
      profit: true, weightGrams: true, itemType: true, total: true,
      quantity: true, categoryId: true, itemName: true,
      sale: { select: { branchId: true } },
    },
  });

  let globalLineProfit = 0;
  let globalGramsSold = 0;
  let globalSaleMoneyForAvg = 0;
  for (const l of lines) {
    const bid = l.sale.branchId;
    const r = rows.get(bid);
    if (!r) continue;
    const p = l.profit.toNumber();
    const g = l.itemType && l.weightGrams ? l.weightGrams.toNumber() : 0;
    r.lineProfit += p;
    r.gramsSold += g;
    globalLineProfit += p;
    globalGramsSold += g;
    globalSaleMoneyForAvg += l.total.toNumber();
  }

  let deliveriesMoneyAll = 0;
  let deliveriesProfitAll = 0;
  let deliveriesGramsAll = 0;
  for (const d of deliveries) {
    const r = rows.get(d.branchId);
    if (!r) continue;
    r.deliveries += d.total.toNumber();
    r.deliveriesCount += 1;
    r.deliveryProfit += d.profit.toNumber();
    deliveriesMoneyAll += d.total.toNumber();
    deliveriesProfitAll += d.profit.toNumber();
    deliveriesGramsAll += d.weightGrams.toNumber();
  }

  let purchasesMoneyAll = 0;
  let kasrBuyGrams = 0;
  let kasrBuyMoney = 0;
  for (const p of purchases) {
    const r = rows.get(p.branchId);
    if (!r) continue;
    r.purchases += p.total.toNumber();
    r.purchasesCount += 1;
    purchasesMoneyAll += p.total.toNumber();
    const g = round3(p.items.reduce((a, i) => a + i.refinedWeightGrams.toNumber(), 0));
    kasrBuyGrams += g;
    kasrBuyMoney += p.total.toNumber();
  }

  const byBranch = [...rows.values()]
    .map((r) => ({
      id: r.id,
      name: r.name,
      sales: round2(r.sales),
      salesCount: r.salesCount,
      profit: round2(r.lineProfit + r.deliveryProfit - r.expenses),
      expenses: round2(r.expenses),
      expensesCount: r.expensesCount,
      returnsCount: r.returnsCount,
      purchases: round2(r.purchases),
      purchasesCount: r.purchasesCount,
      deliveries: round2(r.deliveries),
      deliveriesCount: r.deliveriesCount,
      gramsSold: round3(r.gramsSold),
    }))
    .sort((a, b) => b.sales - a.sales);

  const sum = (f: (r: BranchRow) => number) => [...rows.values()].reduce((a, r) => a + f(r), 0);
  const totalSales = sum((r) => r.sales);
  const totalExpenses = sum((r) => r.expenses);
  const totalReturnsAgg = await prisma.saleReturn.count({ where: { sale: saleWhere } });

  const kpis = {
    sales: round2(totalSales),
    salesCount: sum((r) => r.salesCount),
    profit: round2(globalLineProfit + deliveriesProfitAll - totalExpenses),
    profitRate: totalSales > 0 ? round2(((globalLineProfit + deliveriesProfitAll - totalExpenses) / totalSales) * 100) : 0,
    expenses: round2(totalExpenses),
    expensesCount: sum((r) => r.expensesCount),
    purchases: round2(purchasesMoneyAll),
    purchasesCount: sum((r) => r.purchasesCount),
    deliveries: round2(deliveriesMoneyAll),
    deliveriesCount: sum((r) => r.deliveriesCount),
    gramsSold: round3(globalGramsSold),
    returnsCount: totalReturnsAgg,
    net: round2(totalSales + deliveriesMoneyAll - purchasesMoneyAll - totalExpenses),
  };
  const topMap = new Map<string, { categoryId: number | null; name: string; count: number; revenue: number; profit: number; grams: number }>();
  const lineNames = await resolveLineNames(lines);

  for (let idx = 0; idx < lines.length; idx++) {
    const l = lines[idx];
    const meta = lineNames[idx];
    const key = meta.key;
    let row = topMap.get(key);
    if (!row) {
      row = { categoryId: meta.categoryId, name: meta.name, count: 0, revenue: 0, profit: 0, grams: 0 };
      topMap.set(key, row);
    }
    row.count += l.quantity;
    row.revenue += l.total.toNumber();
    row.profit += l.profit.toNumber();
    if (l.itemType && l.weightGrams) row.grams += l.weightGrams.toNumber();
  }
  const allTop = [...topMap.values()].map((x) => ({
    ...x,
    revenue: round2(x.revenue),
    profit: round2(x.profit),
    grams: round3(x.grams),
  }));
  const topItems = [...allTop].sort((a, b) => b.profit - a.profit).slice(0, 8);
  const topSold = [...allTop].sort((a, b) => b.revenue - a.revenue).slice(0, 8);

  // ── متوسطات عمليات الفضة + تعاملات الموردين ──
  const silverOps = {
    kasrBuy: {
      grams: round3(kasrBuyGrams),
      money: round2(kasrBuyMoney),
      avg: kasrBuyGrams > 0 ? round2(kasrBuyMoney / kasrBuyGrams) : null,
    },
    delivery: {
      grams: round3(deliveriesGramsAll),
      money: round2(deliveriesMoneyAll),
      avg: deliveriesGramsAll > 0 ? round2(deliveriesMoneyAll / deliveriesGramsAll) : null,
      profit: round2(deliveriesProfitAll),
    },
    sales: {
      grams: round3(globalGramsSold),
      money: round2(globalSaleMoneyForAvg),
      avg: globalGramsSold > 0 ? round2(globalSaleMoneyForAvg / globalGramsSold) : null,
      profit: round2(globalLineProfit),
    },
    supplierMen: { grams: 0, money: 0, avg: null as number | null },
    supplierWomen: { grams: 0, money: 0, avg: null as number | null },
    logs: movementCount,
  };

  interface SupRow {
    id: number;
    name: string;
    grams: number; menGrams: number; womenGrams: number; money: number;
    invoicesCount: number; advances: number; paidEgpValue: number;
    paidMoney: number; paidSilverGrams: number;
    byMethod: Record<string, { amount: number; egpValue: number }>;
  }
  const supMap = new Map<number, SupRow>();
  const ensureSup = (id: number, name: string) => {
    let r = supMap.get(id);
    if (!r) {
      r = { id, name, grams: 0, menGrams: 0, womenGrams: 0, money: 0, invoicesCount: 0, advances: 0, paidEgpValue: 0, paidMoney: 0, paidSilverGrams: 0, byMethod: {} };
      supMap.set(id, r);
    }
    return r;
  };
  for (const inv of invoices) {
    const row = ensureSup(inv.supplier.id, inv.supplier.name);
    row.invoicesCount += 1;
    row.advances += (inv.advanceAmount?.toNumber() ?? 0);
    for (const i of inv.items) {
      row.grams += i.weightGrams.toNumber();
      row.money += i.price.toNumber();
      if (i.silverType === 'MEN') row.menGrams += i.weightGrams.toNumber();
      else if (i.silverType === 'WOMEN') row.womenGrams += i.weightGrams.toNumber();
    }
    for (const pay of inv.payments) {
      if (pay.method === 'SILVER') {
        row.paidSilverGrams += pay.amount.toNumber();
      } else {
        row.paidEgpValue += pay.egpValue.toNumber();
        row.paidMoney += pay.egpValue.toNumber();
      }
      const bm = (row.byMethod[pay.method] ??= { amount: 0, egpValue: 0 });
      bm.amount += pay.amount.toNumber();
      bm.egpValue += pay.egpValue.toNumber();
      if (pay.isAdvance) row.advances += pay.egpValue.toNumber();
    }
    for (const a of inv.advances) {
      if (a.method === 'SILVER') {
        row.paidSilverGrams += a.amount.toNumber();
      } else {
        row.paidEgpValue += a.egpValue.toNumber();
        row.paidMoney += a.egpValue.toNumber();
      }
    }
  }
  // متوسطات شراء الرجالي/الحريمي من فواتير الموردين
  let supMenGrams = 0; let supMenMoney = 0; let supWomenGrams = 0; let supWomenMoney = 0;
  for (const inv of invoices) {
    for (const i of inv.items) {
      if (i.silverType === 'MEN') { supMenGrams += i.weightGrams.toNumber(); supMenMoney += i.price.toNumber(); }
      else { supWomenGrams += i.weightGrams.toNumber(); supWomenMoney += i.price.toNumber(); }
    }
  }
  silverOps.supplierMen = {
    grams: round3(supMenGrams),
    money: round2(supMenMoney),
    avg: supMenGrams > 0 ? round2(supMenMoney / supMenGrams) : null,
  };
  silverOps.supplierWomen = {
    grams: round3(supWomenGrams),
    money: round2(supWomenMoney),
    avg: supWomenGrams > 0 ? round2(supWomenMoney / supWomenGrams) : null,
  };

  const suppliersPanel = [...supMap.values()]
    .map((s) => ({
      id: s.id,
      name: s.name,
      weightGrams: round3(s.grams),
      menGrams: round3(s.menGrams),
      womenGrams: round3(s.womenGrams),
      money: round2(s.money),
      avgPricePerGram: s.grams > 0 ? round2(s.money / s.grams) : null,
      invoicesCount: s.invoicesCount,
      advances: round2(s.advances),
      paidEgpValue: round2(s.paidEgpValue),
      paidMoney: round2(s.paidMoney),
      paidSilverGrams: round3(s.paidSilverGrams),
      byMethod: Object.fromEntries(
        Object.entries(s.byMethod).map(([m, v]) => [m, { amount: round2(v.amount), egpValue: round2(v.egpValue) }]),
      ),
    }))
    .sort((a, b) => b.weightGrams - a.weightGrams || b.paidEgpValue - a.paidEgpValue);

  // ── آخر الأنشطة ──
  const [recentSales, recentExpenses, recentDeliveries, recentPurchases, recentInvoices] = await Promise.all([
    prisma.sale.findMany({
      where: { branchId: { in: ids } },
      orderBy: { saleDate: 'desc' }, take: 6,
      include: { cashier: { select: { name: true } }, branch: { select: { name: true } } },
    }),
    prisma.expense.findMany({
      where: { branchId: { in: ids } },
      orderBy: { occurredAt: 'desc' }, take: 4,
      include: { branch: { select: { name: true } } },
    }),
    prisma.scrapDelivery.findMany({
      where: { branchId: { in: ids } },
      orderBy: { createdAt: 'desc' }, take: 3,
      include: { branch: { select: { name: true } } },
    }),
    prisma.scrapPurchase.findMany({
      where: { branchId: { in: ids } },
      orderBy: { createdAt: 'desc' }, take: 3,
      include: { branch: { select: { name: true } } },
    }),
    prisma.supplierInvoice.findMany({
      where: { branchId: { in: ids } },
      orderBy: { createdAt: 'desc' }, take: 3,
      include: {
        branch: { select: { name: true } },
        supplier: { select: { name: true } },
        items: { select: { weightGrams: true } },
      },
    }),
  ]);

  const acts: Activity[] = [];
  for (const s of recentSales)
    acts.push({ kind: 'SALE', title: `بيعة #${s.id}`, branch: s.branch.name, user: s.cashier?.name, money: s.totalAmount.toNumber(), time: s.saleDate.toISOString() });
  for (const e of recentExpenses)
    acts.push({ kind: 'EXPENSE', title: `مصروف (${EXPENSE_LABELS[e.type] ?? e.type})`, branch: e.branch.name, money: -e.amount.toNumber(), time: e.occurredAt.toISOString() });
  for (const d of recentDeliveries)
    acts.push({ kind: 'DELIVERY', title: `تسليم كسر #${d.id}`, branch: d.branch.name, money: d.total.toNumber(), silverDelta: -d.weightGrams.toNumber(), time: d.createdAt.toISOString() });
  for (const pu of recentPurchases)
    acts.push({ kind: 'SCRAP_IN', title: `شراء كسر #${pu.id}`, branch: pu.branch.name, money: -pu.total.toNumber(), time: pu.createdAt.toISOString() });
  for (const inv of recentInvoices)
    acts.push({ kind: 'SUPPLIER_INVOICE', title: `فاتورة ${inv.supplier.name} #${inv.id}`, branch: inv.branch.name, silverDelta: round3(inv.items.reduce((a, i) => a + i.weightGrams.toNumber(), 0)), time: inv.createdAt.toISOString() });
  acts.sort((a, b) => b.time.localeCompare(a.time));

  // ── رؤى ──
  const insights: { type: 'positive' | 'warning' | 'negative' | 'info'; title: string; detail: string }[] = [];
  if (byBranch.length > 0) {
    const bestProfit = [...byBranch].sort((a, b) => b.profit - a.profit)[0];
    insights.push(
      bestProfit.profit >= 0
        ? { type: 'positive' as const, title: 'أقوى فرع ربحًا', detail: `${bestProfit.name} بربح ${bestProfit.profit} ج.م` }
        : { type: 'negative' as const, title: 'نتيجة سلبية', detail: `أعلى فرع ربحًا هو ${bestProfit.name} ولكنه خاسر (${bestProfit.profit} ج.م)` },
    );
    const bestSales = byBranch[0];
    if (bestSales.sales > 0)
      insights.push({ type: 'positive', title: 'الأعلى مبيعات', detail: `${bestSales.name} بمبيعات ${bestSales.sales} ج.م (${bestSales.salesCount} فاتورة)` });
  }
  if (kpis.profit < 0)
    insights.push({ type: 'negative', title: 'النتيجة الإجمالية خسارة', detail: `صافي الربح في الفترة ${kpis.profit} ج.م` });
  if (kpis.sales > 0 && kpis.expenses / kpis.sales > 0.2)
    insights.push({ type: 'warning', title: 'مصروفات مرتفعة', detail: `المصروفات تمثل ${round2((kpis.expenses / kpis.sales) * 100)}% من المبيعات` });
  if (
    silverOps.kasrBuy.avg != null &&
    silverOps.delivery.avg != null &&
    silverOps.delivery.avg < silverOps.kasrBuy.avg
  )
    insights.push({
      type: 'warning',
      title: 'تسليم الكسر بأقل من سعر الشراء',
      detail: `متوسط البيع ${silverOps.delivery.avg} أقل من الشراء ${silverOps.kasrBuy.avg} — خسارة في الكسر`,
    });
  if (topItems[0])
    insights.push({ type: 'positive', title: 'الأكثر ربحًا', detail: `${topItems[0].name} بربح ${topItems[0].profit} ج.م` });

  const stocks = await prisma.silverStock.findMany({
    where: { branchId: { in: ids } },
    select: { branchId: true, type: true, currentGrams: true },
  });
  const silverByBranch = new Map<number, { men: number; women: number; kasr: number; bullion: number; total: number }>();
  for (const st of stocks) {
    const o = silverByBranch.get(st.branchId) ?? { men: 0, women: 0, kasr: 0, bullion: 0, total: 0 };
    const key = st.type === 'SCRAP' ? 'kasr' : (st.type.toLowerCase() as 'men' | 'women' | 'bullion');
    o[key] += st.currentGrams.toNumber();
    silverByBranch.set(st.branchId, o);
  }
  const withSilver = byBranch.map((b) => {
    const s = silverByBranch.get(b.id);
    if (!s)
      return { ...b, silver: { men: 0, women: 0, kasr: 0, bullion: 0, total: 0 } };
    return {
      ...b,
      silver: {
        men: round3(s.men),
        women: round3(s.women),
        kasr: round3(s.kasr),
        bullion: round3(s.bullion),
        total: round3(s.men + s.women + s.kasr + s.bullion),
      },
    };
  });

  res.json({
    range: { from: from ?? null, to: to ?? null },
    kpis,
    byBranch: withSilver,
    topItems,
    topSold,
    silverOps,
    suppliers: suppliersPanel,
    recent: acts.slice(0, 12),
    insights: insights.slice(0, 6),
  });

  // مساعد محلي لتسمية الأسطر
  async function resolveLineNames(
    ls: Array<{ categoryId: number | null; itemName: string; sale: { branchId: number } }>,
  ): Promise<Array<{ key: string; categoryId: number | null; name: string }>> {
    const catIds = [...new Set(ls.map((l) => l.categoryId).filter((v): v is number => v != null))];
    const cats = catIds.length
      ? await prisma.category.findMany({ where: { id: { in: catIds } }, select: { id: true, name: true } })
      : [];
    const names = new Map<any, string>(cats.map((c) => [c.id, c.name]));
    return ls.map((l) =>
      l.categoryId != null
        ? { key: `c${l.categoryId}`, categoryId: l.categoryId, name: names.get(l.categoryId) ?? `قطعة #${l.categoryId}` }
        : { key: `n:${l.itemName}`, categoryId: null, name: l.itemName },
    );
  }
}

// اتجاه المبيعات عبر الزمن — سلسلة كاملة بدون تجميع
export async function getSalesTrend(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.query.branchId) || undefined;
  const granularity = (req.query.granularity as 'year' | 'month' | 'day') || 'month';

  const isAdmin = req.user!.role === 'ADMIN';
  let branches = await prisma.branch.findMany({
    where: isAdmin ? undefined : { users: { some: { id: req.user!.id } } },
    select: { id: true },
  });
  if (branchId) {
    if (!branches.some((b) => b.id === branchId)) throw new AppError(403, 'لا تملك صلاحية الوصول لهذا الفرع');
    branches = branches.filter((b) => b.id === branchId);
  }
  if (branches.length === 0) {
    res.json({ points: [] });
    return;
  }

  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (granularity === 'day') start.setDate(start.getDate() - 29);
  else if (granularity === 'month') {
    start.setDate(1);
    start.setMonth(start.getMonth() - 11);
  } else {
    start.setMonth(0, 1);
    start.setFullYear(start.getFullYear() - 5);
  }

  const sales = await prisma.sale.groupBy({
    by: ['saleDate'],
    where: {
      branchId: { in: branches.map((b) => b.id) },
      status: 'COMPLETED',
      saleDate: { gte: start },
    },
    _sum: { totalAmount: true },
  });

  const buckets = new Map<string, number>();
  const keyOf = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    if (granularity === 'year') return String(y);
    if (granularity === 'month') return `${y}-${m}`;
    return `${y}-${m}-${String(d.getDate()).padStart(2, '0')}`;
  };

  for (const s of sales) {
    const k = keyOf(s.saleDate);
    buckets.set(k, round2((buckets.get(k) ?? 0) + (s._sum?.totalAmount?.toNumber() ?? 0)));
  }

  const points: { label: string; value: number }[] = [];
  if (granularity === 'year') {
    for (let y = start.getFullYear(); y <= now.getFullYear(); y++)
      points.push({ label: String(y), value: buckets.get(String(y)) ?? 0 });
  } else if (granularity === 'month') {
    const cur = new Date(start);
    while (cur <= now) {
      const k = keyOf(cur);
      points.push({ label: k, value: buckets.get(k) ?? 0 });
      cur.setMonth(cur.getMonth() + 1);
    }
  } else {
    const cur = new Date(start);
    for (let i = 0; i < 30; i++) {
      const k = keyOf(cur);
      points.push({ label: k, value: buckets.get(k) ?? 0 });
      cur.setDate(cur.getDate() + 1);
    }
  }

  res.json({ points });
}