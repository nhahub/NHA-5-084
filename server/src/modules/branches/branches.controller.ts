import type { Request, Response } from 'express';
import { Prisma, MovementReason, SilverType } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToAdmins } from '../../lib/socket.js';
import { moveSilver } from '../../lib/silver.js';

export async function listBranches(req: Request, res: Response): Promise<void> {
  const isAdmin = req.user!.role === 'ADMIN';
  const branches = isAdmin
    ? await prisma.branch.findMany({ orderBy: { id: 'asc' }, include: { silverStocks: true, bullions: true } })
    : await prisma.branch.findMany({
        where: { users: { some: { id: req.user!.id } } },
        orderBy: { id: 'asc' },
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
  const { name, address, phone } = req.body;

  const existing = await prisma.branch.findUnique({ where: { name } });
  if (existing) throw new AppError(409, 'اسم الفرع موجود بالفعل');

  const branch = await prisma.branch.create({
    data: { name, address, phone },
  });

  emitToAdmins('branch:created', { id: branch.id, name: branch.name });
  res.status(201).json({ branch });
}

export async function updateBranch(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const { name, address, phone } = req.body;

  const existing = await prisma.branch.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'الفرع غير موجود');

  const dup = await prisma.branch.findUnique({ where: { name } });
  if (dup && dup.id !== id) throw new AppError(409, 'اسم الفرع موجود بالفعل');

  const branch = await prisma.branch.update({ where: { id }, data: { name, address, phone } });
  emitToAdmins('branch:updated', { id: branch.id, name: branch.name });
  res.json({ branch });
}

export async function deleteBranch(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const existing = await prisma.branch.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'الفرع غير موجود');

  await prisma.branch.delete({ where: { id } });
  emitToAdmins('branch:deleted', { id });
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

  const stock = await prisma.silverStock.findUnique({
    where: { branchId_type: { branchId, type } },
  });
  if (!stock) throw new AppError(404, 'رصيد الفضة غير موجود لهذا النوع');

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

  emitToAdmins('silver-stock:updated', serializeStock(updated));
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
    items: { bullionTypeId: number; weightPerBullion: number; count: number }[];
  };

  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(400, 'أضف صنفاً واحداً على الأقل');
  }

  const normalized = items.map((it) => ({
    bullionTypeId: Number(it.bullionTypeId),
    weightPerBullion: Number(it.weightPerBullion),
    count: Number(it.count),
  }));

  for (const it of normalized) {
    if (!Number(it.bullionTypeId)) throw new AppError(400, 'نوع السبيكة مطلوب');
    if (!(Number(it.weightPerBullion) > 0)) throw new AppError(400, 'وزن السبيكة غير صالح');
    if (!Number.isInteger(Number(it.count)) || Number(it.count) < 0) throw new AppError(400, 'العدد غير صالح');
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
    }
  });

  emitToAdmins('bullion:updated', { branchId });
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
      if (!fromBullion || fromBullion.count < count) {
        throw new AppError(400, 'الرصيد غير كافٍ لنوع السبيكة المطلوب');
      }

      await tx.branchBullion.update({
        where: { id: fromBullion.id },
        data: { count: { decrement: count } },
      });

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
    }
  });

  emitToAdmins('bullion:updated', { branchId: fromBranchId });
  emitToAdmins('bullion:updated', { branchId: toBranchId });

  const bullions = await prisma.branchBullion.findMany({
    where: { branchId: fromBranchId },
    include: { bullionType: true },
    orderBy: [{ weightPerBullion: 'asc' }],
  });
  res.status(201).json({ items: bullions.map(serializeBullion) });
}