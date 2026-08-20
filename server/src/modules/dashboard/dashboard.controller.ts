import type { Request, Response } from 'express';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { completedAtRange, createdAtRange } from '../../lib/dateRange.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

type ActivityKind =
  | 'SALE'
  | 'RESERVATION'
  | 'DELIVERY'
  | 'PURCHASE'
  | 'EXPENSE'
  | 'SUPPLIER_INVOICE'
  | 'SUPPLIER_PAYMENT'
  | 'MANUAL_SILVER';

interface Activity {
  kind: ActivityKind;
  title: string;
  branch: string;
  user?: string;
  money?: number;
  silverDelta?: number;
  time: string;
}

const EXPENSE_LABELS: Record<string, string> = {
  RENT: 'إيجار',
  ELECTRICITY: 'كهرباء',
  WATER: 'مية',
  CLEANING: 'منظفات',
  POLISHING: 'أدوات تلميع',
  DAILY: 'يومية',
  OTHER: 'أخرى',
};

interface BranchRow {
  id: number;
  name: string;
  sales: number;
  salesCount: number;
  saleProfit: number;
  deliveryProfit: number;
  expenses: number;
  expensesCount: number;
  purchases: number;
  purchasesCount: number;
  deliveries: number;
  deliveriesCount: number;
  gramsSold: number;
  silver: { men: number; women: number; kasr: number; bullion: number; total: number };
}

// لوحة تحكم موحدة: ملخص الأداء لكل الفروع أو فرع محدد خلال فترة،
// مع مقارنة الفروع، أفضل الأصناف/الخدمات، متوسطات عمليات الفضة، آخر الأنشطة،
// ورؤى محسوبة (قوة/ضعف/تحذير).
export async function getDashboardSummary(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.query.branchId) || undefined;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const range = createdAtRange(from, to);
  const createdAtRangeFilter = range.createdAt ? { createdAt: range.createdAt } : {};

  const isAdmin = req.user!.role === 'ADMIN';
  let branches = await prisma.branch.findMany({
    where: isAdmin ? undefined : { users: { some: { userId: req.user!.id } } },
    orderBy: { id: 'asc' },
    include: { silver: true },
  });

  if (branchId) {
    if (!branches.some((b) => b.id === branchId)) {
      throw new AppError(403, 'لا تملك صلاحية الوصول لهذا الفرع');
    }
    branches = branches.filter((b) => b.id === branchId);
  }

  const empty = () =>
    res.json({
      range: { from: from ?? null, to: to ?? null },
      kpis: {
        sales: 0,
        salesCount: 0,
        profit: 0,
        profitRate: 0,
        expenses: 0,
        expensesCount: 0,
        purchases: 0,
        purchasesCount: 0,
        deliveries: 0,
        deliveriesCount: 0,
        gramsSold: 0,
        net: 0,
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
    empty();
    return;
  }

  const ids = branches.map((b) => b.id);
  const idFilter = { branchId: { in: ids } };

  const [sales, saleItems, completedReservedItems, deliveries, purchases, expenses, invoices, supplierPayments, silverLogs, supplierItems] =
    await Promise.all([
      prisma.sale.findMany({
        where: { ...idFilter, status: { not: 'RETURNED' }, ...range },
        select: {
          id: true,
          branchId: true,
          status: true,
          total: true,
          paidAmount: true,
          wasReserved: true,
          depositAmount: true,
          completedAt: true,
          createdAt: true,
          userId: true,
        },
      }),
      prisma.saleItem.findMany({
        where: {
          categoryType: { in: ['ITEM', 'WORKSHOP'] },
          returned: false,
          sale: {
            ...idFilter,
            status: 'COMPLETE',
            wasReserved: false,
            ...createdAtRangeFilter,
          },
        },
        select: {
          profit: true,
          price: true,
          weightGrams: true,
          sale: { select: { branchId: true } },
        },
      }),
      prisma.saleItem.findMany({
        where: {
          categoryType: { in: ['ITEM', 'WORKSHOP'] },
          returned: false,
          sale: {
            ...idFilter,
            wasReserved: true,
            status: 'COMPLETE',
            ...completedAtRange(from, to),
          },
        },
        select: {
          profit: true,
          price: true,
          weightGrams: true,
          sale: { select: { branchId: true } },
        },
      }),
      prisma.scrapDelivery.findMany({
        where: { ...idFilter, ...range },
        select: {
          id: true,
          branchId: true,
          total: true,
          profit: true,
          weightGrams: true,
          pricePerGram: true,
          sourceType: true,
          createdAt: true,
          userId: true,
        },
      }),
      prisma.scrapPurchase.findMany({
        where: { ...idFilter, ...range },
        select: {
          id: true,
          branchId: true,
          total: true,
          createdAt: true,
          userId: true,
          items: { select: { refinedWeightGrams: true } },
        },
      }),
      prisma.expense.findMany({
        where: { ...idFilter, ...range },
        select: { id: true, branchId: true, category: true, amount: true, createdAt: true, userId: true },
      }),
      prisma.supplierInvoice.findMany({
        where: { ...idFilter, ...range },
        select: { id: true, supplierId: true, branchId: true, paidAmount: true, createdAt: true, userId: true },
      }),
      prisma.supplierPayment.findMany({
        where: { invoice: { branchId: { in: ids } }, ...range },
        select: {
          id: true,
          invoiceId: true,
          method: true,
          amount: true,
          silverType: true,
          usdRate: true,
          silverPricePerGram: true,
          egpValue: true,
          note: true,
          createdAt: true,
          userId: true,
          invoice: { select: { branchId: true, supplierId: true } },
        },
      }),
      prisma.silverLog.findMany({
        where: { ...idFilter, ...range },
        select: {
          id: true,
          branchId: true,
          type: true,
          deltaGrams: true,
          reason: true,
          note: true,
          createdAt: true,
          userId: true,
        },
      }),
      prisma.supplierInvoiceItem.findMany({
        where: { invoice: { branchId: { in: ids }, ...createdAtRangeFilter } },
        select: {
          weightGrams: true,
          price: true,
          systemType: { select: { slug: true } },
          invoice: { select: { supplierId: true } },
        },
      }),
    ]);

  const rows = new Map<number, BranchRow>();
  for (const b of branches) {
    rows.set(b.id, {
      id: b.id,
      name: b.name,
      sales: 0,
      salesCount: 0,
      saleProfit: 0,
      deliveryProfit: 0,
      expenses: 0,
      expensesCount: 0,
      purchases: 0,
      purchasesCount: 0,
      deliveries: 0,
      deliveriesCount: 0,
      gramsSold: 0,
      silver: {
        men: b.silver?.menGrams.toNumber() ?? 0,
        women: b.silver?.womenGrams.toNumber() ?? 0,
        kasr: b.silver?.kasrGrams.toNumber() ?? 0,
        bullion: b.silver?.bullionGrams.toNumber() ?? 0,
        total:
          (b.silver?.menGrams.toNumber() ?? 0) +
          (b.silver?.womenGrams.toNumber() ?? 0) +
          (b.silver?.kasrGrams.toNumber() ?? 0) +
          (b.silver?.bullionGrams.toNumber() ?? 0),
      },
    });
  }

  const fromMs = from ? new Date(from).getTime() : -Infinity;
  const toMs = to ? new Date(to).getTime() : Infinity;

  for (const s of sales) {
    const r = rows.get(s.branchId)!;
    r.salesCount += 1;
    if (s.status === 'RESERVED') {
      r.sales += s.paidAmount.toNumber();
    } else if (s.wasReserved) {
      r.sales += s.depositAmount?.toNumber() ?? 0;
      const completedAt = s.completedAt?.getTime() ?? 0;
      if (completedAt >= fromMs && completedAt <= toMs) {
        r.sales += s.total.toNumber() - (s.depositAmount?.toNumber() ?? 0);
      }
    } else {
      r.sales += s.total.toNumber();
    }
  }

  for (const it of saleItems) {
    const r = rows.get(it.sale.branchId)!;
    r.saleProfit += it.profit.toNumber();
    r.gramsSold += it.weightGrams.toNumber();
  }

  for (const it of completedReservedItems) {
    const r = rows.get(it.sale.branchId)!;
    r.saleProfit += it.profit.toNumber();
    r.gramsSold += it.weightGrams.toNumber();
  }

  for (const d of deliveries) {
    const r = rows.get(d.branchId)!;
    r.deliveries += d.total.toNumber();
    r.deliveriesCount += 1;
    r.deliveryProfit += d.profit.toNumber();
  }

  for (const p of purchases) {
    const r = rows.get(p.branchId)!;
    r.purchases += p.total.toNumber();
    r.purchasesCount += 1;
  }

  for (const e of expenses) {
    const r = rows.get(e.branchId)!;
    r.expenses += e.amount.toNumber();
    r.expensesCount += 1;
  }

  const byBranch = [...rows.values()]
    .map((r) => ({
      id: r.id,
      name: r.name,
      sales: round2(r.sales),
      salesCount: r.salesCount,
      profit: round2(r.saleProfit + r.deliveryProfit - r.expenses),
      expenses: round2(r.expenses),
      expensesCount: r.expensesCount,
      purchases: round2(r.purchases),
      purchasesCount: r.purchasesCount,
      deliveries: round2(r.deliveries),
      deliveriesCount: r.deliveriesCount,
      gramsSold: round3(r.gramsSold),
      silver: {
        men: r.silver.men,
        women: r.silver.women,
        kasr: r.silver.kasr,
        bullion: r.silver.bullion,
        total: round3(r.silver.total),
      },
    }))
    .sort((a, b) => b.sales - a.sales);

  const sum = (f: (r: BranchRow) => number) => [...rows.values()].reduce((a, r) => a + f(r), 0);

  const kpis = {
    sales: round2(sum((r) => r.sales)),
    salesCount: sum((r) => r.salesCount),
    profit: round2(sum((r) => r.saleProfit + r.deliveryProfit - r.expenses)),
    profitRate: 0,
    expenses: round2(sum((r) => r.expenses)),
    expensesCount: sum((r) => r.expensesCount),
    purchases: round2(sum((r) => r.purchases)),
    purchasesCount: sum((r) => r.purchasesCount),
    deliveries: round2(sum((r) => r.deliveries)),
    deliveriesCount: sum((r) => r.deliveriesCount),
    gramsSold: round3(sum((r) => r.gramsSold)),
    net: 0,
  };
  kpis.profitRate = kpis.sales > 0 ? round2((kpis.profit / kpis.sales) * 100) : 0;
  kpis.net = round2(kpis.sales + kpis.deliveries - kpis.purchases - kpis.expenses);

  // أفضل الأصناف/الخدمات
  const topRaw = await prisma.saleItem.findMany({
    where: {
      returned: false,
      sale: { ...idFilter, status: { not: 'RETURNED' }, ...createdAtRangeFilter },
    },
    select: {
      categoryType: true,
      price: true,
      profit: true,
      weightGrams: true,
      category: { select: { id: true, name: true } },
    },
  });
  const itemMap = new Map<
    number,
    { id: number; name: string; type: 'ITEM' | 'WORKSHOP' | 'BULLION'; count: number; sales: number; profit: number; grams: number }
  >();
  for (const it of topRaw) {
    const key = it.category.id;
    let row = itemMap.get(key);
    if (!row) {
      row = { id: key, name: it.category.name, type: it.categoryType, count: 0, sales: 0, profit: 0, grams: 0 };
      itemMap.set(key, row);
    }
    row.count += 1;
    row.sales += it.price.toNumber();
    row.profit += it.profit.toNumber();
    row.grams += it.weightGrams.toNumber();
  }
  const items = [...itemMap.values()].map((x) => ({
    ...x,
    sales: round2(x.sales),
    profit: round2(x.profit),
    grams: round3(x.grams),
  }));
  const topItems = [...items].sort((a, b) => b.profit - a.profit).slice(0, 8);
  const topSold = [...items].sort((a, b) => b.sales - a.sales).slice(0, 8);

  // متوسطات عمليات الفضة
  const kasrBuyGrams = round3(purchases.reduce((a, p) => a + p.items.reduce((x, it) => x + it.refinedWeightGrams.toNumber(), 0), 0));
  const kasrBuyMoney = round2(purchases.reduce((a, p) => a + p.total.toNumber(), 0));
  const deliveryGrams = round3(deliveries.reduce((a, d) => a + d.weightGrams.toNumber(), 0));
  const deliveryMoney = round2(deliveries.reduce((a, d) => a + d.total.toNumber(), 0));
  const saleGrams = round3(saleItems.reduce((a, it) => a + it.weightGrams.toNumber(), 0));
  const saleMoney = round2(saleItems.reduce((a, it) => a + it.price.toNumber(), 0));

  // متوسطات شراء الرجالي/الحريمي من الموردين
  const supplierBySlug: Record<string, { grams: number; money: number }> = {};
  for (const it of supplierItems) {
    const slug = it.systemType?.slug ?? '';
    if (slug !== 'men' && slug !== 'women') continue;
    const acc = (supplierBySlug[slug] ??= { grams: 0, money: 0 });
    acc.grams += it.weightGrams.toNumber();
    acc.money += it.price.toNumber();
  }
  const supplierAvg = (slug: string) => {
    const acc = supplierBySlug[slug];
    return {
      grams: round3(acc?.grams ?? 0),
      money: round2(acc?.money ?? 0),
      avg: acc && acc.grams > 0 ? round2(acc.money / acc.grams) : null,
    };
  };

  const silverOps = {
    kasrBuy: {
      grams: kasrBuyGrams,
      money: kasrBuyMoney,
      avg: kasrBuyGrams > 0 ? round2(kasrBuyMoney / kasrBuyGrams) : null,
    },
    delivery: {
      grams: deliveryGrams,
      money: deliveryMoney,
      avg: deliveryGrams > 0 ? round2(deliveryMoney / deliveryGrams) : null,
      profit: round2(deliveries.reduce((a, d) => a + d.profit.toNumber(), 0)),
    },
    sales: {
      grams: saleGrams,
      money: saleMoney,
      avg: saleGrams > 0 ? round2(saleMoney / saleGrams) : null,
      profit: round2(saleItems.reduce((a, it) => a + it.profit.toNumber(), 0)),
    },
    supplierMen: supplierAvg('men'),
    supplierWomen: supplierAvg('women'),
    logs: silverLogs.length,
  };

  // آخر الأنشطة على النظام
  const userIds = new Set<number>();
  for (const s of sales) userIds.add(s.userId);
  for (const d of deliveries) userIds.add(d.userId);
  for (const p of purchases) userIds.add(p.userId);
  for (const e of expenses) userIds.add(e.userId);
  for (const i of invoices) userIds.add(i.userId);
  for (const p of supplierPayments) userIds.add(p.userId);
  for (const l of silverLogs) if (l.userId) userIds.add(l.userId);
  const users = await prisma.user.findMany({
    where: { id: { in: [...userIds] } },
    select: { id: true, name: true },
  });
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const branchName = new Map(branches.map((b) => [b.id, b.name]));

  const acts: Activity[] = [];
  for (const s of sales) {
    acts.push({
      kind: s.status === 'RESERVED' ? 'RESERVATION' : 'SALE',
      title: s.status === 'RESERVED' ? `حجز #${s.id}` : `بيعة #${s.id}`,
      branch: branchName.get(s.branchId) ?? '',
      user: userName.get(s.userId),
      money: s.total.toNumber(),
      time: s.createdAt.toISOString(),
    });
  }
  for (const d of deliveries) {
    acts.push({
      kind: 'DELIVERY',
      title: `تسليم كسر #${d.id}`,
      branch: branchName.get(d.branchId) ?? '',
      user: userName.get(d.userId),
      money: d.total.toNumber(),
      silverDelta: -d.weightGrams.toNumber(),
      time: d.createdAt.toISOString(),
    });
  }
  for (const p of purchases) {
    acts.push({
      kind: 'PURCHASE',
      title: `شراء كسر #${p.id}`,
      branch: branchName.get(p.branchId) ?? '',
      user: userName.get(p.userId),
      money: -p.total.toNumber(),
      time: p.createdAt.toISOString(),
    });
  }
  for (const e of expenses) {
    acts.push({
      kind: 'EXPENSE',
      title: `مصروف (${EXPENSE_LABELS[e.category] ?? e.category})`,
      branch: branchName.get(e.branchId) ?? '',
      user: userName.get(e.userId),
      money: -e.amount.toNumber(),
      time: e.createdAt.toISOString(),
    });
  }
  for (const inv of invoices) {
    acts.push({
      kind: 'SUPPLIER_INVOICE',
      title: `فاتورة مورد #${inv.id}`,
      branch: branchName.get(inv.branchId) ?? '',
      user: userName.get(inv.userId),
      money: -inv.paidAmount.toNumber(),
      time: inv.createdAt.toISOString(),
    });
  }
  for (const p of supplierPayments) {
    acts.push({
      kind: 'SUPPLIER_PAYMENT',
      title: `دفعة مورد #${p.invoiceId}`,
      branch: branchName.get(p.invoice.branchId) ?? '',
      user: userName.get(p.userId),
      money: p.egpValue.toNumber(),
      time: p.createdAt.toISOString(),
    });
  }
  for (const l of silverLogs) {
    acts.push({
      kind: 'MANUAL_SILVER',
      title: l.reason === 'TRANSFER_OUT' ? 'تحويل فضة صادر' : l.reason === 'TRANSFER_IN' ? 'تحويل فضة وارد' : 'تعديل فضة',
      branch: branchName.get(l.branchId) ?? '',
      user: l.userId ? userName.get(l.userId) : undefined,
      silverDelta: l.deltaGrams.toNumber(),
      time: l.createdAt.toISOString(),
    });
  }
  acts.sort((a, b) => b.time.localeCompare(a.time));
  const recent = acts.slice(0, 12);

  // التعاملات مع الموردين: وزن الفضة + متوسط سعر الجرام + المقدمات + الدفعات بالطرق + عدد الفواتير.
  // يُعرض فقط الموردون النشطون الذين لنا معهم فواتير أو دفعات في الفترة (لا يُعرض المحذوفون).
  const supMap = new Map<
    number,
    {
      id: number;
      name: string;
      grams: number;
      menGrams: number;
      womenGrams: number;
      money: number;
      invoicesCount: number;
      advances: number;
      paidEgpValue: number;
      byMethod: Record<string, { amount: number; egpValue: number }>;
    }
  >();
  const ensureSup = (id: number) => {
    let row = supMap.get(id);
    if (!row) {
      row = { id, name: '', grams: 0, menGrams: 0, womenGrams: 0, money: 0, invoicesCount: 0, advances: 0, paidEgpValue: 0, byMethod: {} };
      supMap.set(id, row);
    }
    return row;
  };
  for (const inv of invoices) ensureSup(inv.supplierId).invoicesCount += 1;
  for (const p of supplierPayments) {
    const row = ensureSup(p.invoice.supplierId);
    row.paidEgpValue += p.egpValue.toNumber();
    const bm = (row.byMethod[p.method] ??= { amount: 0, egpValue: 0 });
    bm.amount += p.amount.toNumber();
    bm.egpValue += p.egpValue.toNumber();
    if (p.note === 'مقدم') row.advances += p.egpValue.toNumber();
  }
  for (const it of supplierItems) {
    const row = supMap.get(it.invoice.supplierId);
    if (!row) continue;
    const slug = it.systemType?.slug;
    row.grams += it.weightGrams.toNumber();
    row.money += it.price.toNumber();
    if (slug === 'men') row.menGrams += it.weightGrams.toNumber();
    else if (slug === 'women') row.womenGrams += it.weightGrams.toNumber();
  }
  let suppliers: Array<{
    id: number;
    name: string;
    weightGrams: number;
    menGrams: number;
    womenGrams: number;
    money: number;
    avgPricePerGram: number | null;
    invoicesCount: number;
    advances: number;
    paidEgpValue: number;
    byMethod: Record<string, { amount: number; egpValue: number }>;
  }> = [];
  if (supMap.size > 0) {
    const activeSup = await prisma.supplier.findMany({
      where: { id: { in: [...supMap.keys()] }, isActive: true },
      select: { id: true, name: true },
    });
    const active = new Map(activeSup.map((s) => [s.id, s.name]));
    suppliers = [...supMap.values()]
      .filter((s) => active.has(s.id))
      .map((s) => ({
        id: s.id,
        name: active.get(s.id) ?? '',
        weightGrams: round3(s.grams),
        menGrams: round3(s.menGrams),
        womenGrams: round3(s.womenGrams),
        money: round2(s.money),
        avgPricePerGram: s.grams > 0 ? round2(s.money / s.grams) : null,
        invoicesCount: s.invoicesCount,
        advances: round2(s.advances),
        paidEgpValue: round2(s.paidEgpValue),
        byMethod: Object.fromEntries(
          Object.entries(s.byMethod).map(([m, v]) => [m, { amount: round2(v.amount), egpValue: round2(v.egpValue) }]),
        ),
      }))
      .filter((s) => s.invoicesCount > 0 || s.paidEgpValue > 0 || s.weightGrams > 0)
      .sort((a, b) => b.weightGrams - a.weightGrams || b.paidEgpValue - a.paidEgpValue);
  }

  // رؤى محسوبة
  const insights: { type: 'positive' | 'warning' | 'negative' | 'info'; title: string; detail: string }[] = [];
  if (byBranch.length > 0) {
    const bestProfit = [...byBranch].sort((a, b) => b.profit - a.profit)[0];
    if (bestProfit.profit >= 0) {
      insights.push({
        type: 'positive',
        title: 'أقوى فرع ربحًا',
        detail: `${bestProfit.name} بربح ${bestProfit.profit} ج.م`,
      });
    } else {
      insights.push({
        type: 'negative',
        title: 'نتيجة سلبية',
        detail: `أعلى فرع ربحًا هو ${bestProfit.name} لكنه خاسر (${bestProfit.profit} ج.م)`,
      });
    }
    const bestSales = [...byBranch].sort((a, b) => b.sales - a.sales)[0];
    if (bestSales && bestSales.sales > 0) {
      insights.push({
        type: 'positive',
        title: 'الأعلى مبيعات',
        detail: `${bestSales.name} بمبيعات ${bestSales.sales} ج.م (${bestSales.salesCount} فاتورة)`,
      });
    }
  }
  if (kpis.profit < 0) {
    insights.push({
      type: 'negative',
      title: 'النتيجة الإجمالية خسارة',
      detail: `صافي الربح في الفترة ${kpis.profit} ج.م`,
    });
  }
  if (kpis.expenses > 0 && kpis.sales > 0 && kpis.expenses / kpis.sales > 0.2) {
    insights.push({
      type: 'warning',
      title: 'مصروفات مرتفعة',
      detail: `المصروفات تمثل ${round2((kpis.expenses / kpis.sales) * 100)}% من المبيعات`,
    });
  }
  if (silverOps.kasrBuy.avg != null && silverOps.delivery.avg != null && silverOps.delivery.avg < silverOps.kasrBuy.avg) {
    insights.push({
      type: 'warning',
      title: 'تسليم الكسر بأقل من سعر الشراء',
      detail: `متوسط البيع ${silverOps.delivery.avg} ج.م أقل من متوسط الشراء ${silverOps.kasrBuy.avg} ج.م — خسارة في الكسر`,
    });
  }
  if (topItems[0]) {
    insights.push({
      type: 'positive',
      title: 'الأكثر ربحًا',
      detail: `${topItems[0].name} بربح ${topItems[0].profit} ج.م (${topItems[0].count} عملية)`,
    });
  }
  if (byBranch.length > 1) {
    const topSales = [...byBranch].sort((a, b) => b.sales - a.sales)[0];
    if (topSales && kpis.sales > 0 && topSales.sales / kpis.sales > 0.7) {
      insights.push({
        type: 'info',
        title: 'تركيز المبيعات',
        detail: `${topSales.name} يستحوذ على ${round2((topSales.sales / kpis.sales) * 100)}% من المبيعات — مخاطرة تركّز`,
      });
    }
  }
  res.json({
    range: { from: from ?? null, to: to ?? null },
    kpis,
    byBranch,
    topItems,
    topSold,
    silverOps,
    suppliers,
    recent,
    insights: insights.slice(0, 6),
  });
}

// اتجاه المبيعات عبر الزمن: تجميع المبيعات بترتيب زمني (بالسنة/الشهر/اليوم)
// مع سلسلة كاملة (مملوءة بالأصفار) حتى يخرج المنحنى متصلاً دون فجوات.
export async function getSalesTrend(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.query.branchId) || undefined;
  const granularity = (req.query.granularity as 'year' | 'month' | 'day') || 'month';

  const isAdmin = req.user!.role === 'ADMIN';
  let branches = await prisma.branch.findMany({
    where: isAdmin ? undefined : { users: { some: { userId: req.user!.id } } },
    select: { id: true },
  });
  if (branchId) {
    if (!branches.some((b) => b.id === branchId)) {
      throw new AppError(403, 'لا تملك صلاحية الوصول لهذا الفرع');
    }
    branches = branches.filter((b) => b.id === branchId);
  }
  if (branches.length === 0) {
    res.json({ points: [] });
    return;
  }

  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (granularity === 'day') {
    start.setDate(start.getDate() - 29);
  } else if (granularity === 'month') {
    start.setDate(1);
    start.setMonth(start.getMonth() - 11);
  } else {
    start.setMonth(0, 1);
    start.setFullYear(start.getFullYear() - 5);
  }

  const sales = await prisma.sale.findMany({
    where: {
      branchId: { in: branches.map((b) => b.id) },
      status: { not: 'RETURNED' },
      createdAt: { gte: start.toISOString() },
    },
    select: {
      createdAt: true,
      completedAt: true,
      status: true,
      total: true,
      paidAmount: true,
      wasReserved: true,
      depositAmount: true,
    },
  });

  const buckets = new Map<string, number>();
  const keyOf = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    if (granularity === 'year') return String(y);
    if (granularity === 'month') return `${y}-${m}`;
    return `${y}-${m}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const add = (d: Date, amount: number) => {
    if (amount === 0) return;
    const k = keyOf(d);
    buckets.set(k, (buckets.get(k) ?? 0) + amount);
  };

  for (const s of sales) {
    const total = s.total.toNumber();
    const deposit = s.depositAmount?.toNumber() ?? 0;
    if (s.status === 'RESERVED') {
      add(s.createdAt, s.paidAmount.toNumber());
    } else if (s.wasReserved) {
      add(s.createdAt, deposit);
      if (s.completedAt) add(s.completedAt, total - deposit);
    } else {
      add(s.createdAt, total);
    }
  }

  const points: { label: string; value: number }[] = [];
  if (granularity === 'year') {
    const minYear = sales.length
      ? sales.reduce((m, s) => Math.min(m, s.createdAt.getFullYear()), now.getFullYear())
      : now.getFullYear();
    for (let y = Math.max(minYear, start.getFullYear()); y <= now.getFullYear(); y++) {
      const k = String(y);
      points.push({ label: k, value: round2(buckets.get(k) ?? 0) });
    }
  } else if (granularity === 'month') {
    const cur = new Date(start);
    while (cur <= now) {
      const k = keyOf(cur);
      points.push({ label: k, value: round2(buckets.get(k) ?? 0) });
      cur.setMonth(cur.getMonth() + 1);
    }
  } else {
    const cur = new Date(start);
    for (let i = 0; i < 30; i++) {
      const k = keyOf(cur);
      points.push({ label: k, value: round2(buckets.get(k) ?? 0) });
      cur.setDate(cur.getDate() + 1);
    }
  }
  res.json({ points });
}