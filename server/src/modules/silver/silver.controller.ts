import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { computeAvgSilverPrice } from '../../lib/silverAvg.js';
import { computeAvgCostByType } from '../suppliers/suppliers.controller.js';
import { emitToBranch } from '../../lib/socket.js';
import type { ConvertSilverInput, SilverPurchaseInput, SilverTransferInput } from './silver.schema.js';

function round3(n: number): number {
  return Math.round((n + Math.abs(n) * 1e-12) * 1000) / 1000;
}

function round2(n: number): number {
  return Math.round((n + Math.abs(n) * 1e-12) * 100) / 100;
}

export function toSilverJson(s: {
  menGrams: { toNumber(): number };
  womenGrams: { toNumber(): number };
  kasrGrams: { toNumber(): number };
  bullionGrams: { toNumber(): number };
  updatedBy: number | null;
  updatedAt: Date;
}) {
  return {
    menGrams: s.menGrams.toNumber(),
    womenGrams: s.womenGrams.toNumber(),
    kasrGrams: s.kasrGrams.toNumber(),
    bullionGrams: s.bullionGrams.toNumber(),
    totalGrams: round3(
      s.menGrams.toNumber() + s.womenGrams.toNumber() + s.kasrGrams.toNumber() + s.bullionGrams.toNumber(),
    ),
    updatedBy: s.updatedBy,
    updatedAt: s.updatedAt,
  };
}

export function serializeSilverLog(l: {
  id: number;
  branchId: number;
  type: string;
  deltaGrams: { toNumber(): number };
  reason: string;
  note: string | null;
  userId: number | null;
  createdAt: Date;
  user?: { id: number; name: string } | null;
}) {
  return {
    id: l.id,
    branchId: l.branchId,
    type: l.type,
    deltaGrams: l.deltaGrams.toNumber(),
    reason: l.reason,
    note: l.note,
    userId: l.userId,
    user: l.user ?? null,
    createdAt: l.createdAt,
  };
}

export async function getSilver(req: Request, res: Response): Promise<void> {  const branchId = Number(req.params.id);
  const silver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (!silver) throw new AppError(404, 'بيانات الفضة غير موجودة لهذا الفرع');
  res.json({ silver: toSilverJson(silver) });
}

export async function updateSilver(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { menGrams, womenGrams, kasrGrams } = req.body;

  const existing = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (!existing) throw new AppError(404, 'بيانات الفضة غير موجودة لهذا الفرع');

  const deltas: Array<{ type: 'MEN' | 'WOMEN' | 'KASR'; delta: number }> = [];
  if (menGrams !== undefined) {
    const d = round3(menGrams - existing.menGrams.toNumber());
    if (Math.abs(d) > 1e-9) deltas.push({ type: 'MEN', delta: d });
  }
  if (womenGrams !== undefined) {
    const d = round3(womenGrams - existing.womenGrams.toNumber());
    if (Math.abs(d) > 1e-9) deltas.push({ type: 'WOMEN', delta: d });
  }
  if (kasrGrams !== undefined) {
    const d = round3(kasrGrams - existing.kasrGrams.toNumber());
    if (Math.abs(d) > 1e-9) deltas.push({ type: 'KASR', delta: d });
  }

  const silver = await prisma.$transaction(async (tx) => {
    // atomic increment/decrement — no read-modify-write race on the balance
    const data: Prisma.BranchSilverUpdateInput = { updatedBy: req.user!.id };
    for (const d of deltas) {
      const col = d.type === 'MEN' ? 'menGrams' : d.type === 'WOMEN' ? 'womenGrams' : 'kasrGrams';
      data[col] = { increment: round3(d.delta) };
    }
    if (deltas.length === 0) {
      return tx.branchSilver.findUnique({ where: { branchId } });
    }
    const s = await tx.branchSilver.update({
      where: { branchId },
      data,
    });
    for (const d of deltas) {
      await tx.silverLog.create({
        data: {
          branchId,
          type: d.type,
          deltaGrams: round3(d.delta),
          reason: 'MANUAL',
          note: 'تعديل يدوي للأرصدة',
          userId: req.user!.id,
        },
      });
    }
    return s;
  });

  if (!silver) throw new AppError(404, 'بيانات الفضة غير موجودة لهذا الفرع');
  emitToBranch(branchId, 'silver:updated', { silver: toSilverJson(silver) });
  res.json({ silver: toSilverJson(silver) });
}

export async function addSilverPurchase(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { type, weightGrams, pricePerGram, note } = req.body as SilverPurchaseInput;

  const existing = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (!existing) throw new AppError(404, 'بيانات الفضة غير موجودة لهذا الفرع');

  const col = type === 'MEN' ? 'menGrams' : type === 'WOMEN' ? 'womenGrams' : 'kasrGrams';
  const weight = round3(weightGrams);
  const ppg = round2(pricePerGram);
  const price = round2(weight * ppg);

  const silver = await prisma.$transaction(async (tx) => {
    const s = await tx.branchSilver.update({
      where: { branchId },
      data: {
        [col]: { increment: weight },
        updatedBy: req.user!.id,
      },
    });
    const purchase = await tx.silverPurchase.create({
      data: {
        branchId,
        userId: req.user!.id,
        type,
        weightGrams: weight,
        pricePerGram: ppg,
        price,
        note: note?.trim() ? note.trim() : null,
      },
    });
    await tx.silverLog.create({
      data: {
        branchId,
        type,
        deltaGrams: weight,
        reason: 'PURCHASE',
        note: note?.trim() ? `إضافة فضة بسعر الجرام ${ppg} جنيه — ${note.trim()}` : `إضافة فضة بسعر الجرام ${ppg} جنيه`,
        userId: req.user!.id,
      },
    });
    return { s, purchase };
  });

  const avgSilverPrice = await computeAvgSilverPrice(branchId);
  emitToBranch(branchId, 'silver:updated', { silver: toSilverJson(silver.s), avgSilverPrice });
  res.status(201).json({
    silver: toSilverJson(silver.s),
    avgSilverPrice,
    purchase: {
      id: silver.purchase.id,
      branchId: silver.purchase.branchId,
      type: silver.purchase.type,
      weightGrams: silver.purchase.weightGrams.toNumber(),
      pricePerGram: silver.purchase.pricePerGram.toNumber(),
      price: silver.purchase.price.toNumber(),
      note: silver.purchase.note,
      createdAt: silver.purchase.createdAt,
    },
  });
}

export async function convertSilver(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { weightGrams, toType, pricePerGramKasr, pricePerGramTarget, note } = req.body as ConvertSilverInput;

  const existing = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (!existing) throw new AppError(404, 'بيانات الفضة غير موجودة لهذا الفرع');

  const weight = round3(weightGrams);
  const kasrPpg = round2(pricePerGramKasr);
  const targetPpg = round2(pricePerGramTarget);
  const targetPrice = round2(weight * targetPpg);
  const available = existing.kasrGrams.toNumber();
  if (weight > round3(available)) {
    throw new AppError(400, `رصيد الكسر غير كافٍ — المتوفر ${available} جم`);
  }

  const targetCol = toType === 'MEN' ? 'menGrams' : 'womenGrams';
  const targetLabel = toType === 'MEN' ? 'الرجالي' : 'الحريمي';

  const silver = await prisma.$transaction(async (tx) => {
    // atomic guarded update — the WHERE clause enforces the kasr sufficiency
    // check (optimistic concurrency), so concurrent conversions cannot oversell
    const guarded = await tx.branchSilver.updateMany({
      where: { branchId, kasrGrams: { gte: weight } },
      data: {
        kasrGrams: { decrement: weight },
        [targetCol]: { increment: weight },
        updatedBy: req.user!.id,
      },
    });
    if (guarded.count !== 1) {
      throw new AppError(400, `رصيد الكسر غير كافٍ — المتوفر ${available} جم`);
    }
    // سجل عملية تحويل كاملة للهدف حتى تنضم لمتوسط كل نوع بمفرده ولكلاهما معاً
    const purchase = await tx.silverPurchase.create({
      data: {
        branchId,
        userId: req.user!.id,
        type: toType,
        weightGrams: weight,
        pricePerGram: targetPpg,
        price: targetPrice,
        note: note?.trim() ? `تحويل من كسر — ${note.trim()}` : 'تحويل من كسر',
      },
    });
    await tx.silverLog.create({
      data: {
        branchId,
        type: 'KASR',
        deltaGrams: -weight,
        reason: 'CONVERSION_OUT',
        note: `تحويل كسر إلى ${targetLabel} بسعر الجرام ${kasrPpg} جنيه${note?.trim() ? ` — ${note.trim()}` : ''}`,
        userId: req.user!.id,
      },
    });
    await tx.silverLog.create({
      data: {
        branchId,
        type: toType,
        deltaGrams: weight,
        reason: 'CONVERSION_IN',
        note: `تحويل من كسر بسعر الجرام ${targetPpg} جنيه${note?.trim() ? ` — ${note.trim()}` : ''}`,
        userId: req.user!.id,
      },
    });
    const s = await tx.branchSilver.findUnique({ where: { branchId } });
    if (!s) throw new AppError(404, 'بيانات الفضة غير موجودة لهذا الفرع');
    return { s, purchase };
  });

  const avgSilverPrice = await computeAvgSilverPrice(branchId);
  emitToBranch(branchId, 'silver:updated', { silver: toSilverJson(silver.s), avgSilverPrice });
  res.status(201).json({
    silver: toSilverJson(silver.s),
    avgSilverPrice,
    purchase: {
      id: silver.purchase.id,
      branchId: silver.purchase.branchId,
      type: silver.purchase.type,
      weightGrams: silver.purchase.weightGrams.toNumber(),
      pricePerGram: silver.purchase.pricePerGram.toNumber(),
      price: silver.purchase.price.toNumber(),
      note: silver.purchase.note,
      createdAt: silver.purchase.createdAt,
    },
  });
}

export async function getSilverAvgCost(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const [men, women, kasr] = await Promise.all([
    computeAvgCostByType(branchId, 'MEN'),
    computeAvgCostByType(branchId, 'WOMEN'),
    computeAvgCostByType(branchId, 'KASR'),
  ]);
  const combined = await computeAvgSilverPrice(branchId);
  res.json({
    men: round2(men),
    women: round2(women),
    kasr: round2(kasr),
    combined: round2(combined),
  });
}

export async function transferSilver(req: Request, res: Response): Promise<void> {
  const fromBranchId = Number(req.params.id);
  const { toBranchId, items } = req.body as SilverTransferInput;

  if (fromBranchId === toBranchId) throw new AppError(400, 'اختر فرعاً آخر للتحويل');

  const [fromBranch, toBranch] = await Promise.all([
    prisma.branch.findUnique({ where: { id: fromBranchId }, include: { silver: true } }),
    prisma.branch.findUnique({ where: { id: toBranchId }, include: { silver: true } }),
  ]);
  if (!fromBranch) throw new AppError(404, 'فرع التحويل غير موجود');
  if (!toBranch) throw new AppError(404, 'الفرع الوجهة غير موجود');

  // تجميع الأوزان حسب النوع
  const byType: Record<'MEN' | 'WOMEN' | 'KASR', number> = { MEN: 0, WOMEN: 0, KASR: 0 };
  for (const it of items) byType[it.type] = round3(byType[it.type] + round3(it.weightGrams));

  // التحقق من توفر الرصيد في الفرع المصدر
  const typeCol = { MEN: 'menGrams', WOMEN: 'womenGrams', KASR: 'kasrGrams' } as const;
  for (const t of Object.keys(byType) as Array<'MEN' | 'WOMEN' | 'KASR'>) {
    if (byType[t] <= 0) continue;
    const available = fromBranch.silver?.[typeCol[t]].toNumber() ?? 0;
    if (byType[t] > round3(available)) {
      const label = t === 'MEN' ? 'الرجالي' : t === 'WOMEN' ? 'الحريمي' : 'الكسر';
      throw new AppError(400, `رصيد الفضة ${label} غير كافٍ في فرع المصدر — المتوفر ${available} جم`);
    }
  }

  const fromSilver = fromBranch.silver;

  await prisma.$transaction(async (tx) => {
    // خصم من المصدر — guarded atomic decrements (the WHERE clause enforces the
    // balance invariant so concurrent transfers cannot oversell the source)
    for (const t of Object.keys(byType) as Array<'MEN' | 'WOMEN' | 'KASR'>) {
      if (byType[t] <= 0) continue;
      const col = typeCol[t];
      const label = t === 'MEN' ? 'الرجالي' : t === 'WOMEN' ? 'الحريمي' : 'الكسر';
      const guarded = await tx.branchSilver.updateMany({
        where: { branchId: fromBranchId, [col]: { gte: byType[t] } },
        data: { [col]: { decrement: byType[t] }, updatedBy: req.user!.id },
      });
      if (guarded.count !== 1) {
        throw new AppError(
          400,
          `رصيد الفضة ${label} غير كافٍ في فرع المصدر — المتوفر ${fromSilver?.[col]?.toNumber() ?? 0} جم`,
        );
      }
    }
    // إضافة للوجهة — atomic increments
    const targetData: Prisma.BranchSilverUncheckedUpdateInput = { updatedBy: req.user!.id };
    for (const t of Object.keys(byType) as Array<'MEN' | 'WOMEN' | 'KASR'>) {
      if (byType[t] <= 0) continue;
      targetData[typeCol[t]] = { increment: byType[t] };
    }
    await tx.branchSilver.upsert({
      where: { branchId: toBranchId },
      create: {
        branchId: toBranchId,
        menGrams: byType.MEN,
        womenGrams: byType.WOMEN,
        kasrGrams: byType.KASR,
        updatedBy: req.user!.id,
      },
      update: targetData,
    });
    // سجل الحركة في الفرعين
    for (const t of Object.keys(byType) as Array<'MEN' | 'WOMEN' | 'KASR'>) {
      if (byType[t] <= 0) continue;
      await tx.silverLog.create({
        data: {
          branchId: fromBranchId,
          type: t,
          deltaGrams: -byType[t],
          reason: 'TRANSFER_OUT',
          note: `تحويل إلى: ${toBranch.name}`,
          userId: req.user!.id,
        },
      });
      await tx.silverLog.create({
        data: {
          branchId: toBranchId,
          type: t,
          deltaGrams: byType[t],
          reason: 'TRANSFER_IN',
          note: `تحويل من: ${fromBranch.name}`,
          userId: req.user!.id,
        },
      });
    }
  });

  const [newFrom, newTo] = await Promise.all([
    prisma.branchSilver.findUnique({ where: { branchId: fromBranchId } }),
    prisma.branchSilver.findUnique({ where: { branchId: toBranchId } }),
  ]);
  if (newFrom) emitToBranch(fromBranchId, 'silver:updated', { silver: toSilverJson(newFrom) });
  if (newTo) emitToBranch(toBranchId, 'silver:updated', { silver: toSilverJson(newTo) });

  res.json({
    from: newFrom ? toSilverJson(newFrom) : null,
    to: newTo ? toSilverJson(newTo) : null,
  });
}

export async function getSilverLog(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.silverLog.count({ where: { branchId } }),
    prisma.silverLog.findMany({
      where: { branchId },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: { user: { select: { id: true, name: true } } },
    }),
  ]);

  res.json({
    items: items.map(serializeSilverLog),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}
