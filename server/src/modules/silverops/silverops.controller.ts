import type { Request, Response } from 'express';
import { Prisma, SilverType } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToBranch, emitToAdmins } from '../../lib/socket.js';
import { moveSilver } from '../../lib/silver.js';
import type { ConversionInput, DistributeUnallocatedInput, ManualAdjustInput, TransferInput } from './silverops.schema.js';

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
        lines: { create: lines.map((l) => ({ type: l.type as SilverType, grams: l.grams, ...(l.carat != null ? { carat: l.carat } : {}) })) },
      },
      include: { lines: true },
    });

    for (const line of created.lines) {
      await moveSilver(tx, {
        branchId: fromBranchId,
        type: line.type,
        deltaGrams: -line.grams.toNumber(),
        ...(line.carat != null ? { carat: line.carat.toNumber() } : {}),
        reason: 'TRANSFER_OUT',
        userId: req.user!.id,
        note: `تحويل #${created.id} إلى ${toBranch.name}${note ? ` — ${note}` : ''}`,
      });
      await moveSilver(tx, {
        branchId: toBranchId,
        type: line.type,
        deltaGrams: line.grams.toNumber(),
        ...(line.carat != null ? { carat: line.carat.toNumber() } : {}),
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
    lines: transfer.lines.map((l) => ({ type: l.type, grams: l.grams.toNumber(), carat: l.carat?.toNumber() ?? null })),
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

// ═══════════ تعديل حركة يدوية (MANUAL) — عكس أثرها ثم إعادة تطبيق القيم الجديدة ═══════════

export async function editManualMovement(req: Request, res: Response): Promise<void> {
  const movementId = Number(req.params.movementId);
  const branchId = Number(req.params.id);
  const body = req.body as Partial<ManualAdjustInput> & { deltaGrams?: number };

  if (body.deltaGrams != null && body.deltaGrams === 0) {
    throw new AppError(400, 'القيمة لا يمكن أن تكون صفرًا');
  }
  if (body.deltaGrams != null && body.deltaGrams > 0 && body.pricePerGram != null && body.pricePerGram <= 0) {
    throw new AppError(400, 'سعر الجرام يجب أن يكون أكبر من صفر');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const m = await tx.silverMovement.findFirst({ where: { id: movementId, branchId } });
    if (!m) throw new AppError(404, 'الحركة غير موجودة');
    if (m.reason !== 'MANUAL') {
      throw new AppError(400, 'لا يمكن تعديل حركة مرتبطة بمستند — تعديل الحركات اليدوية فقط (MANUAL)');
    }

    const oldDelta = m.deltaGrams.toNumber();
    const oldCarat = m.carat?.toNumber() ?? null;
    const oldCategoryId = m.categoryId ?? null;
    const oldRefined = m.refinedWeightGrams?.toNumber() ?? null;

    // عكس أثر الحركة القديمة (الحركة الوحيدة التي تنتمي لهذا السجل)
    await moveSilver(tx, {
      branchId,
      type: m.type,
      deltaGrams: -oldDelta,
      ...(oldCarat != null ? { carat: oldCarat } : {}),
      ...(oldCategoryId != null ? { categoryId: oldCategoryId } : {}),
      reason: 'MANUAL',
      userId: req.user!.id,
      note: `عكس تعديل حركة #${movementId}`,
    });

    const newDelta = body.deltaGrams != null ? body.deltaGrams : oldDelta;
    const newCarat = body.carat !== undefined ? (body.carat ?? null) : oldCarat;
    const newCategoryId = body.categoryId !== undefined ? (body.categoryId ?? null) : oldCategoryId;
    const newRefined = body.refinedWeightGrams !== undefined ? (body.refinedWeightGrams ?? null) : oldRefined;

    // إعادة تطبيق الأثر الجديد
    await moveSilver(tx, {
      branchId,
      type: m.type,
      deltaGrams: newDelta,
      ...(newCarat != null ? { carat: newCarat } : {}),
      ...(newCategoryId != null ? { categoryId: newCategoryId } : {}),
      ...(newRefined != null ? { refinedWeightGrams: newRefined } : {}),
      reason: 'MANUAL',
      userId: req.user!.id,
      note: body.note !== undefined ? (body.note ?? 'تسوية إدارية') : (m.note ?? 'تسوية إدارية'),
      ...(body.pricePerGram !== undefined && newDelta > 0 ? { pricePerGram: body.pricePerGram } : {}),
    });

    // حذف السجل القديم — الأثر أصبح مُمثلاً في الحركة الجديدة فوق رصيد التوازن
    await tx.silverMovement.delete({ where: { id: m.id } });

    const stock = await tx.silverStock.findFirst({ where: { branchId, type: m.type } });
    return { stock };
  });

  const stock = updated.stock!;
  emitToBranch(branchId, 'silver-stock:updated', {
    id: stock.id,
    branchId: stock.branchId,
    type: stock.type,
    currentGrams: stock.currentGrams.toNumber(),
    minStockGrams: stock.minStockGrams.toNumber(),
    low: stock.currentGrams.lessThan(stock.minStockGrams),
  });

  res.json({
    message: 'تم تعديل الحركة بنجاح',
    stock: {
      id: stock.id,
      type: stock.type,
      currentGrams: stock.currentGrams.toNumber(),
      minStockGrams: stock.minStockGrams.toNumber(),
      low: stock.currentGrams.lessThan(stock.minStockGrams),
    },
  });
}

// ═══════════ تحويل كسر → نوع هدف (داخل نفس الفرع) ═══════════

export async function convertSilver(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { gramsIn, toType, pricePerGramTarget, note, carat } = req.body as ConversionInput;

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  // عند اختيار عيار لتحويل الكسر: فحص مسبق لكفاية رصيد الكسر بهذا العيار (قبل أي كتابة) —
  // يُحسب متاح العيار عبر كل تصنيفات الأصناف (نفس منطق خصم moveSilver).
  if (carat != null) {
    const scrapBuckets = await prisma.silverCaratGrams.findMany({
      where: { branchId, type: SilverType.SCRAP, carat },
    });
    const avail = scrapBuckets.reduce((a, b) => a + b.currentGrams.toNumber(), 0);
    const availRounded = Math.round(avail * 1000) / 1000;
    if (availRounded < gramsIn) {
      throw new AppError(400, `رصيد عيار ${carat} في الكسر غير كافٍ — المتوفر ${availRounded} جم والمطلوب ${gramsIn} جم`);
    }
  }

  const conversion = await prisma.$transaction(async (tx) => {
    const created = await tx.silverConversion.create({
      data: {
        branchId,
        gramsIn,
        toType: toType as SilverType,
        ...(carat != null ? { carat: new Prisma.Decimal(carat) } : {}),
        pricePerGramSource: pricePerGramTarget,
        pricePerGramTarget,
      },
    });

    await moveSilver(tx, {
      branchId,
      type: SilverType.SCRAP,
      deltaGrams: -gramsIn,
      ...(carat != null ? { carat } : {}),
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
      ...(carat != null ? { carat } : {}),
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
  const { type, deltaGrams, note, pricePerGram, carat, categoryId, refinedWeightGrams } = req.body as ManualAdjustInput & { pricePerGram?: number };

  if (deltaGrams > 0 && pricePerGram != null && pricePerGram <= 0) {
    throw new AppError(400, 'سعر الجرام يجب أن يكون أكبر من صفر');
  }

  const updated = await prisma.$transaction(async (tx) => {
    // صف مخزون مفقود (فرع قديم اتعمل قبل تحديث البذر، أو صف اتمسح) → ننشئه بلا أثر
    // محاسبي ثم نطبق حركة التعديل فوقه — لا يفشل التعديل اليدوي بخطأ يفقد التحكم.
    let stock = await tx.silverStock.findUnique({
      where: { branchId_type: { branchId, type: type as SilverType } },
    });
    if (!stock) {
      stock = await tx.silverStock.create({
        data: { branchId, type: type as SilverType, currentGrams: 0, minStockGrams: 0 },
      });
    }

    await moveSilver(tx, {
      branchId,
      type: type as SilverType,
      deltaGrams,
      ...(carat != null ? { carat } : {}),
      ...(categoryId != null ? { categoryId } : {}),
      ...(refinedWeightGrams != null ? { refinedWeightGrams } : {}),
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

// ═══════════ توزيع رصيد «بدون عيار» على أصناف بعيارات — لكل الأنواع ═══════════

export async function distributeUnallocated(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { type, lines, note } = req.body as DistributeUnallocatedInput;

  const typeKey = type as SilverType;
  const totalToMove = lines.reduce((a, l) => a + Math.round(l.grams * 10000) / 10000, 0);

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  // (1) صحة الأصناف: كل صنف صنف بيع بالوزن، والرجالي/الحريمي مرتبط بنوعه الأساس
  const catIds = [...new Set(lines.map((l) => l.categoryId))];
  const cats = (await prisma.category.findMany({
    where: { id: { in: catIds } },
    include: { type: true },
  })) as any[];
  if (cats.length !== catIds.length) throw new AppError(400, 'أحد الأصناف غير موجود');
  const catById = new Map(cats.map((c) => [c.id, c]));
  for (const catId of catIds) {
    const c = catById.get(catId)!;
    if (!c.soldByWeight) throw new AppError(400, `الصنف «${c.name}» ليس صنف بيع بالوزن`);
    if (typeKey === SilverType.MEN && c.type?.slug !== 'men') {
      throw new AppError(400, `الصنف «${c.name}» لا ينتمي للفضة الرجالي`);
    }
    if (typeKey === SilverType.WOMEN && c.type?.slug !== 'women') {
      throw new AppError(400, `الصنف «${c.name}» لا ينتمي للفضة الحريمي`);
    }
  }

  // (2) داخل معاملة واحدة: خصم من كل صناديق «بدون عيار» (العيار 0) الموجبة — وليس صندوق «بدون صنف» حصرًا —
  //     حتى يعمل التوزيع لكل الأنواع (رجالي/حريمي/كسر) من أي رصيد بلا عيار مسجّل بصنف أو بدون صنف.
  const updated = await prisma.$transaction(async (tx) => {
    const srcBuckets = await tx.silverCaratGrams.findMany({
      where: { branchId, type: typeKey, carat: 0, currentGrams: { gt: 0 } },
      orderBy: { currentGrams: 'desc' },
    });
    const avail = srcBuckets.reduce((s, b) => s + b.currentGrams.toNumber(), 0);
    const availRounded = Math.round(avail * 1000) / 1000;
    if (availRounded < totalToMove) {
      throw new AppError(
        400,
        `رصيد «بدون عيار» (${typeKey}) غير كافٍ — المتوفر ${availRounded} جم والمطلوب ${Math.round(totalToMove * 1000) / 1000} جم`,
      );
    }

    // الخصم من الصناديق (الأكبر أولًا) حتى تغطية المطلوب بالكامل
    let remaining = totalToMove;
    for (const b of srcBuckets) {
      if (remaining <= 0) break;
      const g = Math.round(b.currentGrams.toNumber() * 1000) / 1000;
      const take = Math.round(Math.min(remaining, g) * 1000) / 1000;
      const res = await tx.silverCaratGrams.updateMany({
        where: {
          branchId: b.branchId,
          type: b.type,
          carat: 0,
          categoryId: b.categoryId,
          currentGrams: { gte: take },
        },
        data: { currentGrams: { decrement: take } },
      });
      if (res.count !== 1) throw new AppError(409, 'تغيّر رصيد «بدون عيار» أثناء التوزيع — أعد المحاولة');
      remaining = Math.round((remaining - take) * 10000) / 10000;
    }

    // خصم الإجمالي من المخزون الكلي — يعود بالكامل عبر السطور الموجبة فيبقى صافي النوع كما هو
    const stockDebit = await tx.silverStock.updateMany({
      where: { branchId, type: typeKey, currentGrams: { gte: totalToMove } },
      data: { currentGrams: { decrement: totalToMove } },
    });
    if (stockDebit.count !== 1) {
      const stock = await tx.silverStock.findUnique({ where: { branchId_type: { branchId, type: typeKey } } });
      throw new AppError(400, `رصيد الفضة غير كافٍ (${typeKey}) — المتوفر ${stock?.currentGrams.toNumber() ?? 0} جم`);
    }

    // حركة سحب إجمالية «بدون عيار» (بلا شارة صنف) لسجل الحركة
    await tx.silverMovement.create({
      data: {
        branchId,
        type: typeKey,
        deltaGrams: new Prisma.Decimal(-totalToMove),
        reason: 'ALLOCATE',
        userId: req.user!.id,
        note: `سحب «بدون عيار» لتوزيعه على الأصناف${note ? ` — ${note}` : ''}`,
      },
    });

    // إضافة لكل سطر: صنف + عيار — ينعكس على رصيد الصنف والعيار معًا
    for (const line of lines) {
      await moveSilver(tx, {
        branchId,
        type: typeKey,
        deltaGrams: line.grams,
        carat: line.carat,
        categoryId: line.categoryId,
        reason: 'ALLOCATE',
        userId: req.user!.id,
        note: `استلام «${catById.get(line.categoryId)?.name ?? '#' + line.categoryId}» عيار ${line.carat} من رصيد بدون عيار${note ? ` — ${note}` : ''}`,
      });
    }

    return tx.silverStock.findUnique({ where: { branchId_type: { branchId, type: typeKey } } });
  });

  // البث: الرصيد الإجمالي للنوع لم يتغير (نقل داخلي) — نُعلِم الأجهزة لتحدث توزيع العيارات/الأصناف
  emitToBranch(branchId, 'silver-carat:updated', { branchId, type: typeKey, totalMoved: totalToMove });

  res.json({
    moved: totalToMove,
    type: typeKey,
    stock: updated
      ? {
          id: updated.id,
          type: updated.type,
          currentGrams: updated.currentGrams.toNumber(),
          minStockGrams: updated.minStockGrams.toNumber(),
          low: updated.currentGrams.lessThan(updated.minStockGrams),
        }
      : null,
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
      carat: m.carat?.toNumber() ?? null,
      categoryId: m.categoryId ?? null,
      refinedWeightGrams: m.refinedWeightGrams?.toNumber() ?? null,
      pricePerGram: m.pricePerGram?.toNumber() ?? null,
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

// ═══════════ أرصدة الأصناف (الجرامات لكل صنف داخل كل نوع من أنواع الفضة) ═══════════

export async function listCategoryGrams(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);

  const rows = await prisma.silverCategoryGrams.findMany({
    where: { branchId },
    include: { category: { select: { id: true, name: true } } },
  });

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      branchId: r.branchId,
      type: r.type,
      categoryId: r.categoryId,
      currentGrams: r.currentGrams.toNumber(),
      categoryName: r.category ? { id: r.category.id, name: r.category.name } : null,
    })),
  });
}

// ═══════════ أرصدة العيارات (توزيع رصيد كل نوع على العيارات + أصنافها) ═══════════

export async function listCaratGrams(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);

  const rows = await prisma.silverCaratGrams.findMany({
    where: { branchId },
    include: { category: { select: { id: true, name: true } } },
    orderBy: [{ type: 'asc' }, { carat: 'asc' }, { categoryId: 'asc' }],
  });

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      branchId: r.branchId,
      type: r.type,
      carat: r.carat.toNumber(),
      categoryId: r.categoryId,
      currentGrams: r.currentGrams.toNumber(),
      categoryName: r.category ? { id: r.category.id, name: r.category.name } : null,
    })),
  });
}