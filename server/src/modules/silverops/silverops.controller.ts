import type { Request, Response } from 'express';
import { Prisma, SilverType } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToBranch, emitToAdmins } from '../../lib/socket.js';
import { moveSilver } from '../../lib/silver.js';
import type { ConversionInput, ManualAdjustInput, TransferInput } from './silverops.schema.js';

/** بث الأرصدة المتأثرة بشكل لحظي للفرع (يصل للأدمن عبر غرف الفروع) */
async function broadcastStock(branchId: number, types: SilverType[]): Promise<void> {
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

// ═══════════ تحويل فضة بين فرعين — خصم محكم من المصدر + إضافة للوجهة ═══════════

export async function transferSilver(req: Request, res: Response): Promise<void> {
  const fromBranchId = Number(req.params.id);
  const { toBranchId, lines, note } = req.body as TransferInput;

  if (toBranchId === fromBranchId) throw new AppError(400, 'لا يمكن التحويل لنفس الفرع');

  const [fromBranch, toBranch] = await Promise.all([
    prisma.branch.findUnique({ where: { id: fromBranchId } }),
    prisma.branch.findUnique({ where: { id: toBranchId } }),
  ]);
  if (!fromBranch) throw new AppError(404, 'الفرع المصدر غير موجود');
  if (!toBranch) throw new AppError(404, 'الفرع الهدف غير موجود');

  const transfer = await prisma.$transaction(async (tx) => {
    const created = await tx.silverTransfer.create({
      data: {
        fromBranchId,
        toBranchId,
        note: note ?? null,
        lines: { create: lines.map((l) => ({ type: l.type as SilverType, grams: l.grams })) },
      },
      include: { lines: true },
    });

    for (const line of created.lines) {
      await moveSilver(tx, {
        branchId: fromBranchId,
        type: line.type,
        deltaGrams: -line.grams.toNumber(),
        reason: 'TRANSFER_OUT',
        userId: req.user!.id,
        note: `تحويل #${created.id} إلى ${toBranch.name}${note ? ` — ${note}` : ''}`,
      });
      await moveSilver(tx, {
        branchId: toBranchId,
        type: line.type,
        deltaGrams: line.grams.toNumber(),
        reason: 'TRANSFER_IN',
        userId: req.user!.id,
        note: `تحويل وارد #${created.id} من ${fromBranch.name}${note ? ` — ${note}` : ''}`,
      });
    }

    return created;
  });

  const payload = {
    id: transfer.id,
    fromBranchId,
    toBranchId,
    note: transfer.note ?? null,
    createdAt: transfer.createdAt,
    lines: transfer.lines.map((l) => ({ type: l.type, grams: l.grams.toNumber() })),
  };
  emitToBranch(fromBranchId, 'silver-transfer:created', { transfer: payload });
  emitToBranch(toBranchId, 'silver-transfer:created', { transfer: payload });
  emitToAdmins('silver-transfer:created', { transfer: payload });

  const transferredTypes = transfer.lines.map((l) => l.type);
  await Promise.all([
    broadcastStock(fromBranchId, transferredTypes),
    broadcastStock(toBranchId, transferredTypes),
  ]);

  res.status(201).json({ transfer: payload });
}

// ═══════════ تحويل كسر → نوع هدف (داخل نفس الفرع) ═══════════

export async function convertSilver(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { gramsIn, toType, pricePerGramTarget, note } = req.body as ConversionInput;

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  const conversion = await prisma.$transaction(async (tx) => {
    const created = await tx.silverConversion.create({
      data: {
        branchId,
        gramsIn,
        toType: toType as SilverType,
        pricePerGramSource: pricePerGramTarget,
        pricePerGramTarget,
      },
    });

    await moveSilver(tx, {
      branchId,
      type: SilverType.SCRAP,
      deltaGrams: -gramsIn,
      reason: 'CONVERSION_OUT',
      docType: undefined,
      docId: created.id,
      userId: req.user!.id,
      note: `تحويل كسر → ${toType}${note ? ` — ${note}` : ''}`,
    });
    await moveSilver(tx, {
      branchId,
      type: toType as SilverType,
      deltaGrams: gramsIn,
      reason: 'CONVERSION_IN',
      docType: undefined,
      docId: created.id,
      userId: req.user!.id,
      note: `تحويل كسر ← ${toType}${note ? ` — ${note}` : ''}`,
    });

    return created;
  });

  emitToBranch(branchId, 'silver-convert:created', {
    conversion: {
      id: conversion.id,
      gramsIn: conversion.gramsIn.toNumber(),
      toType: conversion.toType,
    },
  });

  await broadcastStock(branchId, [SilverType.SCRAP, conversion.toType as SilverType]);

  res.status(201).json({
    conversion: {
      id: conversion.id,
      branchId: conversion.branchId,
      gramsIn: conversion.gramsIn.toNumber(),
      toType: conversion.toType,
      pricePerGramSource: conversion.pricePerGramSource.toNumber(),
      pricePerGramTarget: conversion.pricePerGramTarget.toNumber(),
      createdAt: conversion.createdAt,
    },
  });
}

// ═══════════ تعديل يدوي محاسبي — يمر إجباريًا عبر moveSilver(MANUAL) ═══════════

export async function manualAdjust(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { type, deltaGrams, note, pricePerGram } = req.body as ManualAdjustInput & { pricePerGram?: number };

  if (deltaGrams > 0 && pricePerGram != null && pricePerGram <= 0) {
    throw new AppError(400, 'سعر الجرام يجب أن يكون أكبر من صفر');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const stock = await tx.silverStock.findUnique({
      where: { branchId_type: { branchId, type: type as SilverType } },
    });
    if (!stock) throw new AppError(404, 'رصيد الفضة غير موجود لهذا النوع');

    await moveSilver(tx, {
      branchId,
      type: type as SilverType,
      deltaGrams,
      reason: 'MANUAL',
      userId: req.user!.id,
      note: note ?? 'تسوية إدارية',
      ...(deltaGrams > 0 && pricePerGram != null ? { pricePerGram } : {}),
    });
    return tx.silverStock.findUniqueOrThrow({
      where: { branchId_type: { branchId, type: type as SilverType } },
    });
  });

  emitToBranch(branchId, 'silver-stock:updated', {
    id: updated.id,
    branchId: updated.branchId,
    type: updated.type,
    currentGrams: updated.currentGrams.toNumber(),
    minStockGrams: updated.minStockGrams.toNumber(),
    low: updated.currentGrams.lessThan(updated.minStockGrams),
  });

  res.json({
    stock: {
      id: updated.id,
      type: updated.type,
      currentGrams: updated.currentGrams.toNumber(),
      minStockGrams: updated.minStockGrams.toNumber(),
      low: updated.currentGrams.lessThan(updated.minStockGrams),
    },
  });
}

// ═══════════ سجل حركات الفضة — تدقيق كامل بفلاتر ═══════════

export async function listMovements(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 30);
  const skip = (page - 1) * limit;
  const type = req.query.type as SilverType | undefined;
  const reason = req.query.reason as Prisma.EnumMovementReasonFilter['equals'] | undefined;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;

  const createdAt: Prisma.DateTimeFilter = {};
  if (from) createdAt.gte = new Date(from);
  if (to) createdAt.lte = new Date(to);

  const where: Prisma.SilverMovementWhereInput = {
    branchId,
    ...(type ? { type } : {}),
    ...(reason ? { reason } : {}),
    ...(Object.keys(createdAt).length ? { createdAt } : {}),
  };

  const [total, items, agg] = await Promise.all([
    prisma.silverMovement.count({ where }),
    prisma.silverMovement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: { branch: { select: { name: true } }, user: { select: { id: true, name: true } } },
    }),
    prisma.silverMovement.aggregate({
      where,
      _sum: { deltaGrams: true },
    }),
  ]);

  res.json({
    items: items.map((m) => ({
      id: m.id,
      type: m.type,
      deltaGrams: m.deltaGrams.toNumber(),
      reason: m.reason,
      docType: m.docType ?? null,
      docId: m.docId ?? null,
      userId: m.userId ?? null,
      user: m.user ? { id: m.user.id, name: m.user.name } : null,
      note: m.note ?? null,
      createdAt: m.createdAt,
    })),
    netGrams: agg._sum?.deltaGrams?.toNumber() ?? 0,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

// متوسط سعر الجرام الموحّد لكل الفروع (رجالي + حريمي)
export async function getGlobalAvgPrice(_req: Request, res: Response): Promise<void> {
  const invAgg = await prisma.supplierInvoiceItem.aggregate({
    where: { silverType: { in: ['MEN', 'WOMEN'] } },
    _sum: { price: true, weightGrams: true },
  });
  const manualMovements = await prisma.silverMovement.findMany({
    where: {
      reason: 'MANUAL',
      deltaGrams: { gt: 0 },
      pricePerGram: { not: null },
      type: { in: ['MEN', 'WOMEN'] },
    },
    select: { deltaGrams: true, pricePerGram: true },
  });
  const conversions = await prisma.silverConversion.findMany({
    where: { toType: { in: ['MEN', 'WOMEN'] }, pricePerGramTarget: { gt: 0 } },
    select: { gramsIn: true, pricePerGramTarget: true },
  });

  const invWeight = invAgg._sum?.weightGrams?.toNumber() ?? 0;
  const invValue = invAgg._sum?.price?.toNumber() ?? 0;

  let manualWeight = 0;
  let manualValue = 0;
  for (const m of manualMovements) {
    const g = m.deltaGrams.toNumber();
    const p = m.pricePerGram?.toNumber() ?? 0;
    manualWeight += g;
    manualValue += g * p;
  }

  let convWeight = 0;
  let convValue = 0;
  for (const c of conversions) {
    const w = c.gramsIn.toNumber();
    convWeight += w;
    convValue += w * c.pricePerGramTarget.toNumber();
  }

  const totalWeight = invWeight + manualWeight + convWeight;
  const avg = totalWeight > 0 ? Math.round(((invValue + manualValue + convValue) / totalWeight) * 100) / 100 : 0;

  res.json({ avgSilverPrice: avg });
}