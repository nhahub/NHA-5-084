import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToBranch } from '../../lib/socket.js';
import { toSilverJson } from '../silver/silver.controller.js';
import { computeAvgCostByType } from '../suppliers/suppliers.controller.js';
import { createdAtRange } from '../../lib/dateRange.js';
import type { CreateScrapDeliveryInput, CreateScrapPurchaseInput } from './scrap.schema.js';

function round2(n: number): number {
  return Math.round((n + Math.abs(n) * 1e-12) * 100) / 100;
}

function round3(n: number): number {
  return Math.round((n + Math.abs(n) * 1e-12) * 1000) / 1000;
}

// تحييف: when the incoming carat is not 925, the stored weight is
// (rawWeight / 925) * carat. 925 keeps its raw weight.
export function refineWeight(rawWeight: number, carat: number): number {
  if (Math.abs(carat - 925) < 1e-9) return round3(rawWeight);
  return round3((rawWeight / 925) * carat);
}

export function serializeScrapPurchase(p: {
  id: number;
  total: Prisma.Decimal;
  paymentMethods: unknown;
  note: string | null;
  createdAt: Date;
  userId: number;
  user?: { id: number; name: string } | null;
  items: Array<{
    id: number;
    name: string | null;
    weightGrams: Prisma.Decimal;
    carat: Prisma.Decimal;
    pricePerGram: Prisma.Decimal;
    refinedWeightGrams: Prisma.Decimal;
    price: Prisma.Decimal;
  }>;
}) {
  return {
    id: p.id,
    userId: p.userId,
    user: p.user ?? null,
    total: p.total.toNumber(),
    paymentMethods: (p.paymentMethods as string[]) ?? ['CASH'],
    note: p.note,
    createdAt: p.createdAt,
    items: p.items.map((i) => ({
      id: i.id,
      name: i.name,
      weightGrams: i.weightGrams.toNumber(),
      carat: i.carat.toNumber(),
      pricePerGram: i.pricePerGram.toNumber(),
      refinedWeightGrams: i.refinedWeightGrams.toNumber(),
      price: i.price.toNumber(),
    })),
  };
}

export async function createScrapPurchase(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { items, total, paymentMethods, note } = req.body as CreateScrapPurchaseInput;

  const branch = await prisma.branch.findUnique({
    where: { id: branchId },
    include: { silver: true },
  });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  const normalized = items.map((it) => {
    const raw = round3(it.weightGrams);
    const refined = refineWeight(raw, it.carat);
    const ppg = round2(it.pricePerGram ?? 0);
    return {
      name: it.name ?? null,
      weightGrams: raw,
      carat: round2(it.carat),
      pricePerGram: ppg,
      refinedWeightGrams: refined,
      // سعر الشراء يُحسب على الوزن بعد التحييف (وليس قبل)
      price: round2(ppg > 0 ? refined * ppg : (it.price ?? 0)),
    };
  });
  const totalRefined = round3(normalized.reduce((sum, n) => sum + n.refinedWeightGrams, 0));

  const purchase = await prisma.$transaction(async (tx) => {
    const p = await tx.scrapPurchase.create({
      data: {
        branchId,
        userId: req.user!.id,
        total: round2(total),
        paymentMethods,
        note: note ?? null,
        items: {
          create: normalized.map((n) => ({
            name: n.name,
            weightGrams: new Prisma.Decimal(n.weightGrams),
            carat: new Prisma.Decimal(n.carat),
            pricePerGram: new Prisma.Decimal(n.pricePerGram),
            refinedWeightGrams: new Prisma.Decimal(n.refinedWeightGrams),
            price: new Prisma.Decimal(n.price),
          })),
        },
      },
      include: {
        user: { select: { id: true, name: true } },
        items: true,
      },
    });

    if (branch.silver) {
      await tx.branchSilver.update({
        where: { branchId },
        data: {
          kasrGrams: { increment: totalRefined },
          updatedBy: req.user!.id,
        },
      });
    }
    return p;
  });

  const newSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (newSilver) emitToBranch(branchId, 'silver:updated', { silver: toSilverJson(newSilver) });
  emitToBranch(branchId, 'scrap:created', { purchase: serializeScrapPurchase(purchase) });

  res.status(201).json({
    purchase: serializeScrapPurchase(purchase),
    silver: newSilver ? toSilverJson(newSilver) : null,
  });
}

export async function listScrapPurchases(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const where = { branchId, ...createdAtRange(from, to) };

  const [total, items] = await Promise.all([
    prisma.scrapPurchase.count({ where }),
    prisma.scrapPurchase.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        user: { select: { id: true, name: true } },
        items: true,
      },
    }),
  ]);

  res.json({
    items: items.map(serializeScrapPurchase),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

// متوسط سعر شراء الكسر للفرع = مجموع أسعار الشراء ÷ مجموع الأوزان بعد التحييف
export async function computeAvgCostPerGram(branchId: number): Promise<number> {
  return computeAvgCostByType(branchId, 'KASR');
}

export function serializeScrapDelivery(d: {
  id: number;
  sourceType: string;
  weightGrams: Prisma.Decimal;
  pricePerGram: Prisma.Decimal;
  total: Prisma.Decimal;
  avgCostPerGram: Prisma.Decimal;
  costTotal: Prisma.Decimal;
  profit: Prisma.Decimal;
  paymentMethods: unknown;
  note: string | null;
  createdAt: Date;
  userId: number;
  user?: { id: number; name: string } | null;
}) {
  return {
    id: d.id,
    userId: d.userId,
    user: d.user ?? null,
    sourceType: d.sourceType,
    weightGrams: d.weightGrams.toNumber(),
    pricePerGram: d.pricePerGram.toNumber(),
    total: d.total.toNumber(),
    avgCostPerGram: d.avgCostPerGram.toNumber(),
    costTotal: d.costTotal.toNumber(),
    profit: d.profit.toNumber(),
    paymentMethods: (d.paymentMethods as string[]) ?? ['CASH'],
    note: d.note,
    createdAt: d.createdAt,
  };
}

export async function createScrapDelivery(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { sourceType, weightGrams, pricePerGram, paymentMethods, note } = req.body as CreateScrapDeliveryInput;
  const weight = round3(weightGrams);

  const branch = await prisma.branch.findUnique({
    where: { id: branchId },
    include: { silver: true },
  });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');
  if (!branch.silver) throw new AppError(400, 'لا توجد أرصدة فضة لهذا الفرع');
  const branchSilver = branch.silver;

  const sourceCol =
    sourceType === 'MEN' ? 'menGrams' : sourceType === 'WOMEN' ? 'womenGrams' : 'kasrGrams';
  const sourceLabel = sourceType === 'MEN' ? 'الرجالي' : sourceType === 'WOMEN' ? 'الحريمي' : 'الكسر';
  const available = branchSilver[sourceCol].toNumber();

  // متوسط سعر الشراء حسب نوع الفضة المُسلَّم (رجالي/حريمي من فواتير الموردين، كسر من مشتريات الكسر)
  const avgPrecise = await computeAvgCostByType(branchId, sourceType as 'MEN' | 'WOMEN' | 'KASR');
  const avgCostPerGram = round2(avgPrecise);
  const total = round2(weight * pricePerGram);
  const costTotal = round2(weight * avgCostPerGram);
  const profit = round2(total - costTotal);

  const delivery = await prisma.$transaction(async (tx) => {
    const d = await tx.scrapDelivery.create({
      data: {
        branchId,
        userId: req.user!.id,
        sourceType,
        weightGrams: new Prisma.Decimal(weight),
        pricePerGram: new Prisma.Decimal(round2(pricePerGram)),
        total: new Prisma.Decimal(total),
        avgCostPerGram: new Prisma.Decimal(avgCostPerGram),
        costTotal: new Prisma.Decimal(costTotal),
        profit: new Prisma.Decimal(profit),
        paymentMethods,
        note: note ?? null,
      },
      include: {
        user: { select: { id: true, name: true } },
      },
    });

    // guarded atomic decrement — the WHERE clause enforces the balance
    // invariant so concurrent deliveries cannot oversell the same stock
    const guarded = await tx.branchSilver.updateMany({
      where: { branchId, [sourceCol]: { gte: weight } },
      data: { [sourceCol]: { decrement: weight }, updatedBy: req.user!.id },
    });
    if (guarded.count !== 1) {
      throw new AppError(400, `رصيد الفضة ${sourceLabel} غير كافٍ — المتوفر ${fmt2(available)} جم`);
    }
    return d;
  });

  const newSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (newSilver) emitToBranch(branchId, 'silver:updated', { silver: toSilverJson(newSilver) });
  emitToBranch(branchId, 'scrap:delivered', { delivery: serializeScrapDelivery(delivery) });

  res.status(201).json({
    delivery: serializeScrapDelivery(delivery),
    silver: newSilver ? toSilverJson(newSilver) : null,
  });
}

export async function listScrapDeliveries(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const where = { branchId, ...createdAtRange(from, to) };

  const [total, items] = await Promise.all([
    prisma.scrapDelivery.count({ where }),
    prisma.scrapDelivery.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: { user: { select: { id: true, name: true } } },
    }),
  ]);

  res.json({
    items: items.map(serializeScrapDelivery),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

export async function getScrapAvgCost(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const type = (req.query.type as string | undefined) ?? 'KASR';
  const avgCostPerGram = round2(await computeAvgCostByType(branchId, type as 'MEN' | 'WOMEN' | 'KASR'));
  res.json({ avgCostPerGram });
}

function fmt2(n: number): string {
  return n.toFixed(2);
}