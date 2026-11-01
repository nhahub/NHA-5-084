import type { Request, Response } from 'express';
import { Prisma, MovementReason, SilverType } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToBranch, emitToAdmins } from '../../lib/socket.js';
import { audit } from '../../lib/audit.js';
import { moveSilver, getAvgCostByType, round2, round3 } from '../../lib/silver.js';
import { MIN_STOCK, SILVER_TYPES } from '../../db/bootstrap.js';

export async function listBranches(req: Request, res: Response): Promise<void> {
  const isAdmin = req.user!.role === 'ADMIN';
  const orderBy = [{ branchOrder: 'asc' as const }, { id: 'asc' as const }];
  const branches = isAdmin
    ? await prisma.branch.findMany({ orderBy, include: { silverStocks: true, bullions: true } })
    : await prisma.branch.findMany({
        where: { users: { some: { id: req.user!.id } } },
        orderBy,
        include: { silverStocks: true, bullions: true },
      });

  // متوسط سعر الغرام لكل فرع — بناءً على حركات شراء الفضة داخل الفرع فقط:
  // (1) فواتير الموردين (رجالي/حريمي) · (2) تحويل الكسر لرجالي/حريمي · (3) إضافات الأدمن اليدوية بسعر الغرام
  const ids = branches.map((b) => b.id);
  const avgByBranch = await computeAvgPriceByBranch(ids);

  res.json({
    items: branches.map((branch) => {
      const silverBase = branch.silverStocks.reduce(
        (stock, item) => {
          if (item.type === 'BULLION') return stock; // السبائك تُحسب من مخزون السبائك الحقيقي
          const key = item.type === 'MEN' ? 'menGrams' : item.type === 'WOMEN' ? 'womenGrams' : 'kasrGrams';
          stock[key] = item.currentGrams.toNumber();
          return stock;
        },
        { menGrams: 0, womenGrams: 0, kasrGrams: 0, bullionGrams: 0 },
      );
      const bullionRefined = Math.round(
        branch.bullions.reduce((acc, b) => acc + ((b.count * b.weightPerBullion.toNumber()) * 999) / 925, 0) * 1000,
      ) / 1000;
      return {
        id: branch.id,
        name: branch.name,
        branchOrder: branch.branchOrder,
        silver: { ...silverBase, bullionGrams: bullionRefined },
        avgSilverPrice: avgByBranch.get(branch.id) ?? 0,
      };
    }),
  });
}

/**
 * متوسط سعر شراء الغرام (رجالي + حريمي) لكل فرع مستقلًا، من مصادر:
 * 1) أسطر فواتير الموردين (price ÷ weight) · 2) تحويل الكسر إلى رجالي/حريمي بسعر التحويل
 * 3) الإضافات اليدوية للأدمن بسعر الغرام (silverMovement MANUAL)
 * = Σ(جرام × سعر) ÷ Σ(جرام) — بلا تداخل بين الفروع.
 */
async function computeAvgPriceByBranch(ids: number[]): Promise<Map<number, number>> {
  const acc = new Map<number, { w: number; v: number }>();
  const add = (branchId: number, w: number, v: number) => {
    const e = acc.get(branchId) ?? { w: 0, v: 0 };
    e.w += w;
    e.v += v;
    acc.set(branchId, e);
  };

  if (ids.length) {
    // 1) فواتير الموردين
    const invItems = await prisma.supplierInvoiceItem.findMany({
      where: { invoice: { branchId: { in: ids } }, silverType: { in: ['MEN', 'WOMEN'] } },
      select: { price: true, weightGrams: true, invoice: { select: { branchId: true } } },
    });
    for (const it of invItems) {
      add(it.invoice.branchId, it.weightGrams.toNumber(), it.price.toNumber());
    }

    // 2) تحويل الكسر إلى رجالي/حريمي — بسعر الجرام الذي سجله الأدمن في التحويل
    const convs = await prisma.silverConversion.findMany({
      where: { branchId: { in: ids }, toType: { in: ['MEN', 'WOMEN'] }, pricePerGramTarget: { gt: 0 } },
      select: { branchId: true, gramsIn: true, pricePerGramTarget: true },
    });
    for (const c of convs) {
      add(c.branchId, c.gramsIn.toNumber(), c.gramsIn.toNumber() * c.pricePerGramTarget.toNumber());
    }

    // 3) الإضافات اليدوية بسعر الغرام
    const manual = await prisma.silverMovement.findMany({
      where: {
        branchId: { in: ids },
        reason: 'MANUAL',
        deltaGrams: { gt: 0 },
        type: { in: ['MEN', 'WOMEN'] },
        pricePerGram: { not: null },
      },
      select: { branchId: true, deltaGrams: true, pricePerGram: true },
    });
    for (const m of manual) {
      const w = m.deltaGrams.toNumber();
      add(m.branchId, w, w * (m.pricePerGram?.toNumber() ?? 0));
    }
  }

  const out = new Map<number, number>();
  for (const [id, e] of acc) {
    out.set(id, e.w > 0 ? Math.round((e.v / e.w) * 100) / 100 : 0);
  }
  return out;
}

export async function getBranch(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const branch = await prisma.branch.findUnique({ where: { id } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');
  res.json({ branch });
}

export async function createBranch(req: Request, res: Response): Promise<void> {
  const { name, address, phone, branchOrder } = req.body;

  const existing = await prisma.branch.findUnique({ where: { name } });
  if (existing) throw new AppError(409, 'اسم الفرع موجود بالفعل');

  const branch = await prisma.branch.create({
    data: {
      name,
      address,
      phone,
      branchOrder: branchOrder ?? (await nextBranchOrder()),
    },
  });

  // أنشئ أرصدة الفضة الافتراضية للفرع الجديد مباشرة (نفس منطق البذر) — حتى يعمل
  // تعديل الرصيد اليدوي والتحويلات والبيع فورًا دون انتظار أول حركة فضة.
  await prisma.silverStock.createMany({
    data: SILVER_TYPES.map((type) => ({
      branchId: branch.id,
      type,
      currentGrams: 0,
      minStockGrams: MIN_STOCK[type],
    })),
    skipDuplicates: true,
  });

  emitToAdmins('branch:created', { id: branch.id, name: branch.name, branchOrder: branch.branchOrder });

  await audit({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'BRANCH_CREATE',
    entity: 'BRANCH',
    entityId: branch.id,
    detail: { name: branch.name, address: branch.address, phone: branch.phone },
    ip: req.ip,
  });

  res.status(201).json({ branch });
}

export async function updateBranch(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const { name, address, phone, branchOrder } = req.body;

  const existing = await prisma.branch.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'الفرع غير موجود');

  const dup = name !== undefined ? await prisma.branch.findUnique({ where: { name } }) : null;
  if (dup && dup.id !== id) throw new AppError(409, 'اسم الفرع موجود بالفعل');

  const branch = await prisma.branch.update({
    where: { id },
    data: { name, address, phone, branchOrder },
  });
  emitToAdmins('branch:updated', { id: branch.id, name: branch.name, branchOrder: branch.branchOrder });

  await audit({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'BRANCH_UPDATE',
    entity: 'BRANCH',
    entityId: id,
    detail: { name, address, phone, branchOrder },
    ip: req.ip,
  });

  res.json({ branch });
}

/** أصغر رقم ترتيب تالٍ لتفرع جديد (يظهر آخر الفروع) */
async function nextBranchOrder(): Promise<number> {
  const last = await prisma.branch.findFirst({ orderBy: [{ branchOrder: 'desc' }, { id: 'desc' }] });
  return (last?.branchOrder ?? 0) + 1;
}

export async function deleteBranch(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);

  // الفحص والحذف داخل معاملة واحدة بقفل الصف — الصفوف المرتبطة بالفرع (FK) تُؤجل لانتهاء المعاملة
  const deleted = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM branches WHERE id = ${id} FOR UPDATE`;
    const existing = await tx.branch.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'الفرع غير موجود');

    // حارس محوري: الحذف يمسح التاريخ المالي للفرع بالكامل عبر CASCADE
    // (مبيعات/مرتجعات/مدفوعات/مصروفات/فواتير موردين/مشتريات وتسليم كسر/فضة)
    // وكذلك سجلات تحويل الفضة التي يشارك فيها الطرف الآخر — فتآكل تاريخ الفروع المجاورة.
    const [sales, expenses, scrapPurchases, scrapDeliveries, supplierInvoices, bullionPurchases, movements, transfers, suppliers] =
      await Promise.all([
        tx.sale.count({ where: { branchId: id } }),
        tx.expense.count({ where: { branchId: id } }),
        tx.scrapPurchase.count({ where: { branchId: id } }),
        tx.scrapDelivery.count({ where: { branchId: id } }),
        tx.supplierInvoice.count({ where: { branchId: id } }),
        tx.bullionPurchase.count({ where: { branchId: id } }),
        tx.silverMovement.count({ where: { branchId: id } }),
        tx.silverTransfer.count({ where: { OR: [{ fromBranchId: id }, { toBranchId: id }] } }),
        tx.supplier.count({ where: { branchId: id } }),
      ]);

    const scope: Array<[string, number]> = [
      ['بيعة', sales],
      ['مصروف', expenses],
      ['شراء كسر', scrapPurchases],
      ['تسليم كسر', scrapDeliveries],
      ['فاتورة مورد', supplierInvoices],
      ['شراء سبيكة', bullionPurchases],
      ['حركة فضة', movements],
      ['تحويل فضة', transfers],
      ['مورد', suppliers],
    ];
    const active = scope.filter(([, c]) => c > 0);
    if (active.length > 0) {
      const summary = active.map(([label, c]) => `${label}: ${c}`).join('، ');
      throw new AppError(
        400,
        `لا يمكن حذف الفرع — لديه سجل مالي محفوظ (${summary}). عطّل الفرع أو تعامل مع فروعه بدل الحذف`,
      );
    }

    await tx.branch.delete({ where: { id } });
    return existing;
  });

  emitToAdmins('branch:deleted', { id });

  await audit({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'BRANCH_DELETE',
    entity: 'BRANCH',
    entityId: id,
    detail: { name: deleted.name },
    ip: req.ip,
  });

  res.json({ message: 'تم حذف الفرع' });
}

// ============================================================
// Silver stocks — أرصدة الفضة بالجرام لكل نوع مع حد أدنى للتنبيه
// ============================================================

function serializeStock(s: {
  id: number;
  branchId: number;
  type: string;
  currentGrams: Prisma.Decimal;
  minStockGrams: Prisma.Decimal;
}) {
  return {
    id: s.id,
    branchId: s.branchId,
    type: s.type,
    currentGrams: s.currentGrams.toNumber(),
    minStockGrams: s.minStockGrams.toNumber(),
    low: s.currentGrams.lessThan(s.minStockGrams),
  };
}

export async function listSilverStocks(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const stocks = await prisma.silverStock.findMany({
    where: { branchId },
    orderBy: { type: 'asc' },
  });
  res.json({ items: stocks.map(serializeStock) });
}

// تعديل يدوي نهائي (ضبط قيمة) — أدمن فقط
export async function updateSilverStock(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const type = req.params.type as 'MEN' | 'WOMEN' | 'SCRAP';
  const { currentGrams, minStockGrams } = req.body;

  // صف مخزون مفقود (فرع قديم أو صف اتمسح) → ننشئه بلا أثر محاسبي ثم نطبق التعديل.
  let stock = await prisma.silverStock.findUnique({
    where: { branchId_type: { branchId, type } },
  });
  if (!stock) {
    stock = await prisma.silverStock.create({
      data: { branchId, type: type as SilverType, currentGrams: 0, minStockGrams: 0 },
    });
  }

  await prisma.$transaction(async (tx) => {
    if (currentGrams !== undefined) {
      const delta = Number(currentGrams) - stock.currentGrams.toNumber();
      if (delta !== 0) {
        await moveSilver(tx, {
          branchId,
          type: type as SilverType,
          deltaGrams: delta,
          reason: 'MANUAL' as MovementReason,
          userId: req.user!.id,
          note: 'تعديل يدوي للرصيد',
        });
      }
    }
    if (minStockGrams !== undefined) {
      await tx.silverStock.update({
        where: { branchId_type: { branchId, type } },
        data: { minStockGrams },
      });
    }
  });

  const updated = await prisma.silverStock.findUniqueOrThrow({
    where: { branchId_type: { branchId, type } },
  });

  emitToBranch(branchId, 'silver-stock:updated', serializeStock(updated));
  res.json({ stock: serializeStock(updated) });
}

// ============================================================
// BULLIONS — مخزون السبائك حسب النوع
// ============================================================

function serializeBullion(b: {
  id: number;
  bullionTypeId: number | null;
  weightPerBullion: Prisma.Decimal;
  count: number;
  bullionType?: { id: number; name: string } | null;
}) {
  return {
    id: b.id,
    bullionTypeId: b.bullionTypeId,
    bullionTypeName: b.bullionType?.name ?? null,
    weightPerBullion: b.weightPerBullion.toNumber(),
    count: b.count,
    totalWeight: round3Safe(b.count * b.weightPerBullion.toNumber()),
    refinedGrams: Math.round(((b.count * b.weightPerBullion.toNumber()) * 999) / 925 * 1000) / 1000,
  };
}

function round3Safe(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export async function listBullions(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const bullions = await prisma.branchBullion.findMany({
    where: { branchId },
    include: { bullionType: true },
    orderBy: [{ weightPerBullion: 'asc' }],
  });
  res.json({ items: bullions.map(serializeBullion) });
}

export async function createBullion(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { items } = req.body as {
    items: { bullionTypeId: number; weightPerBullion: number; count: number; costPerGram: number }[];
  };

  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(400, 'أضف صنفاً واحداً على الأقل');
  }

  const normalized = items.map((it) => ({
    bullionTypeId: Number(it.bullionTypeId),
    weightPerBullion: Number(it.weightPerBullion),
    count: Number(it.count),
    costPerGram: Number(it.costPerGram),
  }));

  for (const it of normalized) {
    if (!Number(it.bullionTypeId)) throw new AppError(400, 'نوع السبيكة مطلوب');
    if (!(Number(it.weightPerBullion) > 0)) throw new AppError(400, 'وزن السبيكة غير صالح');
    if (!Number.isInteger(Number(it.count)) || Number(it.count) < 0) throw new AppError(400, 'العدد غير صالح');
    if (!(Number(it.costPerGram) > 0)) throw new AppError(400, 'سعر شراء جرام السبيكة مطلوب');
  }

  const typeIds = [...new Set(normalized.map((it) => it.bullionTypeId))];
  const typeCount = await prisma.bullionType.count({ where: { id: { in: typeIds } } });
  if (typeCount !== typeIds.length) throw new AppError(404, 'نوع السبيكة غير موجود');

  await prisma.$transaction(async (tx) => {
    for (const it of normalized) {
      await tx.branchBullion.upsert({
        where: {
          branchId_bullionTypeId_weightPerBullion: {
            branchId,
            bullionTypeId: it.bullionTypeId,
            weightPerBullion: it.weightPerBullion,
          },
        },
        update: { count: { increment: it.count } },
        create: { branchId, bullionTypeId: it.bullionTypeId, weightPerBullion: it.weightPerBullion, count: it.count },
      });
      if (it.count > 0) {
        await tx.bullionPurchase.create({
          data: {
            branchId,
            bullionTypeId: it.bullionTypeId,
            weightPerBullion: it.weightPerBullion,
            count: it.count,
            originalGrams: round3(it.weightPerBullion * it.count),
            costPerGram: round2(it.costPerGram),
            userId: req.user!.id,
          },
        });
      }
    }
  });

  emitToBranch(branchId, 'bullion:updated', { branchId });
  const bullions = await prisma.branchBullion.findMany({
    where: { branchId },
    include: { bullionType: true },
    orderBy: [{ weightPerBullion: 'asc' }],
  });
  res.status(201).json({ items: bullions.map(serializeBullion) });
}

export async function transferBullions(req: Request, res: Response): Promise<void> {
  const fromBranchId = Number(req.params.id);
  const { toBranchId, items } = req.body as {
    toBranchId: number;
    items: { bullionTypeId: number; weightPerBullion: number; count: number }[];
  };

  if (!Number(toBranchId) || toBranchId === fromBranchId) {
    throw new AppError(400, 'اختر فرعاً وجهة صحيحاً');
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(400, 'أضف صنفاً واحداً على الأقل للتحويل');
  }

  const typeIds = [...new Set(items.map((it) => Number(it.bullionTypeId)))];
  const typeCount = await prisma.bullionType.count({ where: { id: { in: typeIds } } });
  if (typeCount !== typeIds.length) throw new AppError(404, 'نوع السبيكة غير موجود');

  await prisma.$transaction(async (tx) => {
    // سعر شراء السبائك في المصدر — يُنقل للوجهة كأساس تكلفة
    const carriedCost = await getAvgCostByType(tx, fromBranchId, SilverType.BULLION);
    for (const it of items) {
      const bullionTypeId = Number(it.bullionTypeId);
      const weightPerBullion = Number(it.weightPerBullion);
      const count = Number(it.count);

      if (!Number(bullionTypeId)) throw new AppError(400, 'نوع السبيكة مطلوب');
      if (!(Number(weightPerBullion) > 0)) throw new AppError(400, 'وزن السبيكة غير صالح');
      if (!Number.isInteger(count) || count <= 0) throw new AppError(400, 'العدد غير صالح');

      const fromBullion = await tx.branchBullion.findUnique({
        where: {
          branchId_bullionTypeId_weightPerBullion: {
            branchId: fromBranchId,
            bullionTypeId,
            weightPerBullion,
          },
        },
      });
      if (!fromBullion) {
        throw new AppError(400, 'الرصيد غير كافٍ لنوع السبيكة المطلوب');
      }

      // خصم ذرّي مشروط — يضمن ألا يتجاوز التحويل الرصيد المتاح حتى عند تزامن التحويلات
      const decremented = await tx.branchBullion.updateMany({
        where: { id: fromBullion.id, count: { gte: count } },
        data: { count: { decrement: count } },
      });
      if (decremented.count === 0) {
        throw new AppError(400, 'الرصيد غير كافٍ لنوع السبيكة المطلوب');
      }

      await tx.branchBullion.upsert({
        where: {
          branchId_bullionTypeId_weightPerBullion: {
            branchId: toBranchId,
            bullionTypeId,
            weightPerBullion,
          },
        },
        update: { count: { increment: count } },
        create: { branchId: toBranchId, bullionTypeId, weightPerBullion, count },
      });

      if (carriedCost > 0) {
        await tx.bullionPurchase.create({
          data: {
            branchId: toBranchId,
            bullionTypeId,
            weightPerBullion,
            count,
            originalGrams: round3(weightPerBullion * count),
            costPerGram: round2(carriedCost),
            userId: req.user!.id,
          },
        });
      }
    }
  });

  emitToBranch(fromBranchId, 'bullion:updated', { branchId: fromBranchId });
  emitToBranch(toBranchId, 'bullion:updated', { branchId: toBranchId });

  const bullions = await prisma.branchBullion.findMany({
    where: { branchId: fromBranchId },
    include: { bullionType: true },
    orderBy: [{ weightPerBullion: 'asc' }],
  });
  res.status(201).json({ items: bullions.map(serializeBullion) });
}

// حذف صف سبائك من رصيد الفرع — لتنظيف صفوف بلا نوع (نوع محذوف) لا يمكن بيعها
export async function deleteBranchBullion(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const bullionId = Number(req.params.bullionId);

  const row = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM branch_bullions WHERE id = ${bullionId} FOR UPDATE`;
    const found = await tx.branchBullion.findFirst({ where: { id: bullionId, branchId } });
    if (!found) throw new AppError(404, 'الصف غير موجود في مخزون الفرع');
    await tx.branchBullion.delete({ where: { id: bullionId } });
    return found;
  });
  void row;

  emitToBranch(branchId, 'bullion:updated', { branchId });
  const bullions = await prisma.branchBullion.findMany({
    where: { branchId },
    include: { bullionType: true },
    orderBy: [{ weightPerBullion: 'asc' }],
  });
  res.json({ items: bullions.map(serializeBullion) });
}