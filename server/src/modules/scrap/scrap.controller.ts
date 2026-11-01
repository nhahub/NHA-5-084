import type { Request, Response } from 'express';
import { Prisma, SilverType } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToBranch } from '../../lib/socket.js';
import { round2, round3, refineWeight, moveSilver, getAvgCostByType } from '../../lib/silver.js';
import type { CreateScrapPurchaseInput, CreateScrapDeliveryInput } from './scrap.schema.js';

async function broadcastSilver(branchId: number, types: SilverType[]): Promise<void> {
  const set = new Set<string>(types);
  if (set.size === 0) return;
  const stocks = await prisma.silverStock.findMany({ where: { branchId } });
  for (const s of stocks) {
    if (set.has(s.type)) {
      emitToBranch(branchId, 'silver-stock:updated', {
        id: s.id,
        branchId: s.branchId,
        type: s.type,
        currentGrams: s.currentGrams.toNumber(),
        minStockGrams: s.minStockGrams.toNumber(),
        low: s.currentGrams.lessThan(s.minStockGrams),
      });
    }
  }
}

const PURCHASE_INCLUDE = {
  payments: true,
  items: true,
  user: { select: { id: true, name: true } },
} satisfies Prisma.ScrapPurchaseInclude;

type PurchaseWithRelations = Prisma.ScrapPurchaseGetPayload<{ include: typeof PURCHASE_INCLUDE }>;

export function serializeScrapPurchase(p: PurchaseWithRelations) {
  return {
    id: p.id,
    branchId: p.branchId,
    userId: p.userId ?? null,
    user: p.user ?? null,
    total: p.total.toNumber(), // المدفوع للعميل
    note: p.note ?? null,
    createdAt: p.createdAt,
    paymentMethods: p.payments.map((pay) => pay.method),
    payments: p.payments.map((pay) => ({
      id: pay.id,
      paymentMethod: pay.method,
      amount: pay.amount.toNumber(),
    })),
    items: p.items.map((i) => ({
      id: i.id,
      name: i.name ?? null,
      weightGrams: i.rawWeightGrams.toNumber(),
      rawWeightGrams: i.rawWeightGrams.toNumber(),
      carat: i.carat.toNumber(),
      categoryId: i.categoryId ?? null,
      refinedWeightGrams: i.refinedWeightGrams.toNumber(),
      pricePerGram: i.pricePerGram.toNumber(),
      price: i.price.toNumber(),
    })),
  };
}

// ═══════════ شراء كسر من عميل — دفع صادر + إضافة محيَّف لرصيد SCRAP ═══════════

export async function createScrapPurchase(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { items, payments, note, total: manualTotal = 0 } = req.body as CreateScrapPurchaseInput;

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  // التحييف والسعر يُحسب على الوزن المحيَّف
  let itemSum = 0;
  let totalRefined = 0;
  const normalized = items.map((it) => {
    const raw = round3(Number(it.rawWeightGrams));
    if (raw <= 0) throw new AppError(400, 'الوزن الخام غير صالح');
    const carat = Number(it.carat);
    const refined = refineWeight(raw, carat);
    const ppg = round2(Number(it.pricePerGram));
    const price = round2(refined * ppg);
    itemSum += price;
    totalRefined += refined;
    return {
      name: it.name ?? null,
      rawWeightGrams: new Prisma.Decimal(raw),
      carat: new Prisma.Decimal(carat),
      ...(it.categoryId != null ? { categoryId: it.categoryId } : {}),
      pricePerGram: new Prisma.Decimal(ppg),
      refinedWeightGrams: new Prisma.Decimal(refined),
      price: new Prisma.Decimal(price),
    };
  });
  const total = round2(Number(manualTotal) > 0 ? Number(manualTotal) : itemSum);
  totalRefined = round3(totalRefined);

  const paidSum = round2(payments.reduce((a, p) => a + Number(p.amount), 0));
  if (Math.abs(paidSum - total) > 0.009) {
    throw new AppError(400, `مجموع الدفعات (${paidSum}) لا يساوي إجمالي الشراء (${total})`);
  }

  const purchase = await prisma.$transaction(async (tx) => {
    const created = await tx.scrapPurchase.create({
      data: {
        branchId,
        userId: req.user!.id,
        total: new Prisma.Decimal(total),
        note: note ?? null,
        items: { create: normalized },
        payments: {
          create: payments.map((p) => ({
            branchId,
            docType: 'SCRAP_PURCHASE' as const,
            method: p.paymentMethod,
            amount: new Prisma.Decimal(round2(Number(p.amount))),
          })),
        },
      },
      include: PURCHASE_INCLUDE,
    });

    // الكسر المحيّف يدخل رصيد SCRAP — حركة لكل سطر لأن كل سطر قد يحمل صنفًا مستقلة
    for (const it of normalized) {
      await moveSilver(tx, {
        branchId,
        type: SilverType.SCRAP,
        deltaGrams: it.refinedWeightGrams.toNumber(),
        ...(it.carat != null ? { carat: it.carat.toNumber() } : {}),
        ...(it.categoryId != null ? { categoryId: it.categoryId } : {}),
        // سعر جرام هذا السطر يدخل المتوسط المرجح المتحرك لرصيد الكسر
        pricePerGram: it.pricePerGram.toNumber(),
        reason: 'SCRAP_IN',
        docType: 'SCRAP_PURCHASE',
        docId: created.id,
        userId: req.user!.id,
        note: `شراء كسر #${created.id}`,
      });
    }

    return created;
  });

  emitToBranch(branchId, 'scrap:created', { purchase: serializeScrapPurchase(purchase) });
  await broadcastSilver(branchId, [SilverType.SCRAP]);
  res.status(201).json({ purchase: serializeScrapPurchase(purchase) });
}

export async function listScrapPurchases(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;

  const createdAt: Prisma.DateTimeFilter = {};
  if (from) createdAt.gte = new Date(from);
  if (to) createdAt.lte = new Date(to);

  const where: Prisma.ScrapPurchaseWhereInput = {
    branchId,
    ...(Object.keys(createdAt).length ? { createdAt } : {}),
  };

  const [total, purchases] = await Promise.all([
    prisma.scrapPurchase.count({ where }),
    prisma.scrapPurchase.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: PURCHASE_INCLUDE,
    }),
  ]);

  res.json({
    items: purchases.map(serializeScrapPurchase),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

// ═══════════ تسليم فضة لتاجر — خصم من المصدر + ربح لحظي ═══════════

const DELIVERY_INCLUDE = {
  payments: true,
  user: { select: { id: true, name: true } },
} satisfies Prisma.ScrapDeliveryInclude;

type DeliveryWithRelations = Prisma.ScrapDeliveryGetPayload<{ include: typeof DELIVERY_INCLUDE }>;

export function serializeScrapDelivery(d: DeliveryWithRelations) {
  return {
    id: d.id,
    branchId: d.branchId,
    userId: d.userId ?? null,
    user: d.user ?? null,
    sourceType: d.sourceType,
    weightGrams: d.weightGrams.toNumber(),
    pricePerGram: d.pricePerGram.toNumber(),
    total: d.total.toNumber(),
    avgCostPerGram: d.avgCostPerGram.toNumber(),
    costTotal: d.costTotal.toNumber(),
    profit: d.profit.toNumber(),
    note: d.note ?? null,
    createdAt: d.createdAt,
    paymentMethods: d.payments.map((pay) => pay.method),
    payments: d.payments.map((pay) => ({
      id: pay.id,
      paymentMethod: pay.method,
      amount: pay.amount.toNumber(),
    })),
  };
}

/** معاينة الربح قبل التأكيد — يستخدمها الواجهة لعرض القيم المتوقعة */
export async function previewDelivery(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const sourceType = req.query.sourceType as SilverType;
  const weightGrams = Number(req.query.weightGrams);
  const pricePerGram = Number(req.query.pricePerGram);

  if (!['MEN', 'WOMEN', 'SCRAP', 'BULLION'].includes(sourceType)) {
    throw new AppError(400, 'نوع المصدر غير صالح');
  }
  if (!(weightGrams > 0) || !(pricePerGram > 0)) throw new AppError(400, 'قيم غير صالحة');

  return prisma.$transaction(async (tx) => {
    // التكلفة تُحسب دائمًا على متوسط شراء الكسر مهما كان نوع رصيد المصدر
    const avg = await getAvgCostByType(tx, branchId, SilverType.SCRAP);
    const avgCostPerGram = round2(avg);
    const total = round2(weightGrams * pricePerGram);
    const costTotal = round2(weightGrams * avgCostPerGram);
    res.json({
      sourceType,
      weightGrams,
      pricePerGram,
      avgCostPerGram,
      costTotal,
      total,
      profit: round2(total - costTotal),
    });
  });
}

/** متوسط تكلفة الغرام — يُستخدم في تسليم الكسر: دائمًا متوسط شراء الكسر */
export async function avgCostByType(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);

  const avg = await prisma.$transaction((tx) => getAvgCostByType(tx, branchId, SilverType.SCRAP));
  res.json({ avgCostPerGram: round2(avg) });
}

// متوسطات تكلفة شراء الفضة حسب النوع (رجالي / حريمي / كسر / سبائك) — تُستخدم لعرض الربح المتوقع أثناء البيع
export async function avgCostsByCategory(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);

  const [men, women, scrap, bullion] = await prisma.$transaction(async (tx) => [
    await getAvgCostByType(tx, branchId, SilverType.MEN),
    await getAvgCostByType(tx, branchId, SilverType.WOMEN),
    await getAvgCostByType(tx, branchId, SilverType.SCRAP),
    await getAvgCostByType(tx, branchId, SilverType.BULLION),
  ]);

  res.json({
    men: round2(men),
    women: round2(women),
    kasr: round2(scrap),
    bullion: round2(bullion),
    combined: round2(men > 0 && women > 0 ? (men + women) / 2 : men > 0 ? men : women),
  });
}

export async function createScrapDelivery(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { sourceType, weightGrams, pricePerGram, payments, note } = req.body as CreateScrapDeliveryInput;

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  const weight = round3(Number(weightGrams));
  const ppg = round2(Number(pricePerGram));

  const delivery = await prisma.$transaction(async (tx) => {
    // التكلفة تُحسب دائمًا على متوسط شراء الكسر مهما كان نوع رصيد المصدر
    const avg = await getAvgCostByType(tx, branchId, SilverType.SCRAP);
    const avgCostPerGram = round2(avg);
    const total = round2(weight * ppg);
    const costTotal = round2(weight * avgCostPerGram);
    const profit = round2(total - costTotal);

    const created = await tx.scrapDelivery.create({
      data: {
        branchId,
        userId: req.user!.id,
        sourceType: sourceType as SilverType,
        weightGrams: new Prisma.Decimal(weight),
        pricePerGram: new Prisma.Decimal(ppg),
        total: new Prisma.Decimal(total),
        avgCostPerGram: new Prisma.Decimal(avgCostPerGram),
        costTotal: new Prisma.Decimal(costTotal),
        profit: new Prisma.Decimal(profit),
        note: note ?? null,
        payments: {
          create: payments.map((p) => ({
            branchId,
            docType: 'SCRAP_DELIVERY' as const,
            method: p.paymentMethod,
            amount: new Prisma.Decimal(round2(Number(p.amount))),
          })),
        },
      },
      include: DELIVERY_INCLUDE,
    });

    await moveSilver(tx, {
      branchId,
      type: sourceType as SilverType,
      deltaGrams: -weight,
      reason: 'DELIVERY_OUT',
      docType: 'SCRAP_DELIVERY',
      docId: created.id,
      userId: req.user!.id,
      note: `تسليم كسر #${created.id}`,
    });

    return created;
  });

  emitToBranch(branchId, 'scrap:delivered', { delivery: serializeScrapDelivery(delivery) });
  await broadcastSilver(branchId, [sourceType as SilverType]);
  res.status(201).json({ delivery: serializeScrapDelivery(delivery) });
}

export async function listScrapDeliveries(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;

  const createdAt: Prisma.DateTimeFilter = {};
  if (from) createdAt.gte = new Date(from);
  if (to) createdAt.lte = new Date(to);

  const where: Prisma.ScrapDeliveryWhereInput = {
    branchId,
    ...(Object.keys(createdAt).length ? { createdAt } : {}),
  };

  const [total, deliveries] = await Promise.all([
    prisma.scrapDelivery.count({ where }),
    prisma.scrapDelivery.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: DELIVERY_INCLUDE,
    }),
  ]);

  res.json({
    items: deliveries.map(serializeScrapDelivery),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}