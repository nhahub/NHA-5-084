import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToBranch } from '../../lib/socket.js';
import { toSilverJson } from '../silver/silver.controller.js';
import { computeAvgCostByType } from '../suppliers/suppliers.controller.js';
import { ensureBullionCategory, refineBullion, roundWeight, syncBullionGrams } from '../../lib/bullion.js';
import { createdAtRange } from '../../lib/dateRange.js';
import type { CreateSaleInput, CompleteReservationInput, EditSaleInput, ReturnSaleInput } from './sales.schema.js';

const SILVER_COLUMN: Record<string, 'menGrams' | 'womenGrams' | 'kasrGrams'> = {
  men: 'menGrams',
  women: 'womenGrams',
  'not-specific': 'kasrGrams',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function serializeSale(s: {
  id: number;
  total: Prisma.Decimal;
  status: string;
  paidAmount: Prisma.Decimal;
  customerName: string | null;
  customerPhone: string | null;
  reservationNote: string | null;
  returnReason: string | null;
  returnedAt: Date | null;
  returnedBy: number | null;
  wasReserved: boolean;
  depositAmount: Prisma.Decimal | null;
  completedAt: Date | null;
  completedBy: number | null;
  editedAt: Date | null;
  editedBy: number | null;
  paymentMethods: unknown;
  note: string | null;
  createdAt: Date;
  userId: number;
  user?: { id: number; name: string } | null;
  items: Array<{
    id: number;
    categoryId: number;
    categoryType: string;
    carat: string | null;
    weightGrams: Prisma.Decimal;
    pricePerGram: Prisma.Decimal;
    price: Prisma.Decimal;
    costPerGram: Prisma.Decimal;
    cost: Prisma.Decimal;
    profit: Prisma.Decimal;
    workshopShare: Prisma.Decimal | null;
    manufacturer: string | null;
    weightPerBullion: Prisma.Decimal | null;
    bullionCount: number | null;
    originalGrams: Prisma.Decimal | null;
    refinedGrams: Prisma.Decimal | null;
    returned: boolean;
    returnReason: string | null;
    returnedAt: Date | null;
    category: { id: number; name: string; categoryType: string; soldByWeight: boolean };
    systemType: { id: number; name: string; slug: string } | null;
  }>;
}) {
  const paid = s.paidAmount.toNumber();
  const total = s.total.toNumber();
  const remaining = s.status === 'RESERVED' ? Math.max(0, Math.round((total - paid) * 100) / 100) : 0;
  return {
    id: s.id,
    userId: s.userId,
    user: s.user ?? null,
    total,
    status: s.status,
    paidAmount: paid,
    remainingAmount: remaining,
    depositAmount: s.depositAmount?.toNumber() ?? null,
    wasReserved: s.wasReserved,
    completedAt: s.completedAt,
    completedBy: s.completedBy,
    editedAt: s.editedAt,
    editedBy: s.editedBy,
    customerName: s.customerName,
    customerPhone: s.customerPhone,
    reservationNote: s.reservationNote,
    returnReason: s.returnReason,
    returnedAt: s.returnedAt,
    returnedBy: s.returnedBy,
    paymentMethods: (s.paymentMethods as string[]) ?? ['CASH'],
    note: s.note,
    createdAt: s.createdAt,
    items: s.items.map((i) => ({
      id: i.id,
      categoryId: i.categoryId,
      category: { id: i.category.id, name: i.category.name, categoryType: i.category.categoryType, soldByWeight: i.category.soldByWeight },
      carat: i.carat,
      weightGrams: i.weightGrams.toNumber(),
      pricePerGram: i.pricePerGram.toNumber(),
      price: i.price.toNumber(),
      costPerGram: i.costPerGram.toNumber(),
      cost: i.cost.toNumber(),
      profit: i.profit.toNumber(),
      workshopShare: i.workshopShare?.toNumber() ?? null,
      manufacturer: i.manufacturer,
      weightPerBullion: i.weightPerBullion?.toNumber() ?? null,
      bullionCount: i.bullionCount,
      originalGrams: i.originalGrams?.toNumber() ?? null,
      refinedGrams: i.refinedGrams?.toNumber() ?? null,
      returned: i.returned,
      returnReason: i.returnReason,
      returnedAt: i.returnedAt,
      systemType: i.systemType,
    })),
  };
}

export async function createSale(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { items, note, paymentMethods, status, paidAmount, customerName, customerPhone, reservationNote } =
    req.body as CreateSaleInput;

  const branch = await prisma.branch.findUnique({
    where: { id: branchId },
    include: { silver: true },
  });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');
  if (!branch.silver) throw new AppError(400, 'لا توجد أرصدة فضة لهذا الفرع');

  const categoryIds = [...new Set(items.flatMap((i) => (i.kind === 'BULLION' ? [] : [i.categoryId])))];
  const categories = await prisma.category.findMany({
    where: { id: { in: categoryIds } },
    include: { type: true },
  });
  const catMap = new Map(categories.map((c) => [c.id, c]));

  // متوسط سعر الشراء لكل نوع (رجالي/حريمي من فواتير الموردين، كسر من مشتريات الكسر)
  const [avgMen, avgWomen, avgKasr] = await Promise.all([
    computeAvgCostByType(branchId, 'MEN'),
    computeAvgCostByType(branchId, 'WOMEN'),
    computeAvgCostByType(branchId, 'KASR'),
  ]);
  const avgCost: Record<string, number> = { MEN: avgMen, WOMEN: avgWomen, KASR: avgKasr };

  const deduct = { menGrams: 0, womenGrams: 0, kasrGrams: 0, bullionGrams: 0 };
  let total = 0;
  const normalized: Array<{
    categoryId: number;
    categoryType: 'ITEM' | 'WORKSHOP' | 'BULLION';
    systemTypeId: number | null;
    carat: string | null;
    weightGrams: number;
    pricePerGram: number;
    price: number;
    costPerGram: number;
    cost: number;
    profit: number;
    workshopShare?: number;
    manufacturer?: string | null;
    weightPerBullion?: number | null;
    bullionCount?: number | null;
    originalGrams?: number | null;
    refinedGrams?: number | null;
  }> = [];
  const bullionToDeduct: Array<{ rowId: number; count: number; weight: number }> = [];
  let bullionCategory: Awaited<ReturnType<typeof ensureBullionCategory>> | null = null;

  for (const item of items) {
    // عنصر سبيكة — يُباع من مخزون السبائك بالفرع (الوزن الأصلي قبل التحييف يُحفظ للإيصال،
    // ويُخصم الوزن المحيّف من رصيد الفضة).
    if (item.kind === 'BULLION') {
      if (!bullionCategory) bullionCategory = await ensureBullionCategory();
      const weight = roundWeight(item.weightPerBullion);
      const row = await prisma.branchBullion.findFirst({
        where: { branchId, manufacturer: item.manufacturer, weightPerBullion: weight },
      });
      if (!row || row.count < item.count) {
        throw new AppError(
          400,
          `العدد غير كافٍ من سبائك ${item.manufacturer} (${weight} جم) — المتوفر ${row?.count ?? 0}`,
        );
      }
      const original = roundWeight(item.count * weight);
      const refined = refineBullion(original);
      const price = round2(original * item.pricePerGram);
      const costPerGram = round2(avgCost['KASR']);
      const cost = round2(refined * costPerGram);
      const profit = round2(price - cost);
      deduct.bullionGrams += refined;
      bullionToDeduct.push({ rowId: row.id, count: item.count, weight });
      normalized.push({
        categoryId: bullionCategory.id,
        categoryType: 'BULLION',
        systemTypeId: null,
        carat: '999',
        weightGrams: refined,
        pricePerGram: item.pricePerGram,
        price,
        costPerGram,
        cost,
        profit,
        manufacturer: item.manufacturer,
        weightPerBullion: weight,
        bullionCount: item.count,
        originalGrams: original,
        refinedGrams: refined,
      });
      total += price;
      continue;
    }

    const cat = catMap.get(item.categoryId);
    if (!cat) throw new AppError(400, `الصنف #${item.categoryId} غير موجود`);

    let weight = item.weightGrams ?? 0;
    let ppg = item.pricePerGram ?? 0;
    let price = item.price;

    if (cat.categoryType === 'ITEM') {
      if (!cat.type?.slug) throw new AppError(400, `الصنف ${cat.name} بدون نوع فئة`);
      if (cat.soldByWeight) {
        if (weight <= 0) throw new AppError(400, `الوزن مطلوب للصنف «${cat.name}»`);
        if (ppg <= 0) throw new AppError(400, `سعر الجرام مطلوب للصنف «${cat.name}»`);
        if (price <= 0) price = round2(weight * ppg);
      } else {
        weight = 0;
        ppg = 0;
      }
      const col = SILVER_COLUMN[cat.type.slug];
      if (!col) throw new AppError(400, `نوع الفئة غير مدعوم للنظام: ${cat.type.slug}`);
      const typeKey = cat.type.slug === 'women' ? 'WOMEN' : cat.type.slug === 'not-specific' ? 'KASR' : 'MEN';
      const carat = item.carat ?? null;
      // لغير عيار 925 يُخصم الوزن المحيّف (weight × carat / 925) من الرصيد،
      // بينما يحتفظ الإيصال بالوزن الأصلي بالعيار المذكور
      const originalGrams = cat.soldByWeight ? weight : 0;
      const refinedGrams = cat.soldByWeight && carat && carat !== '925' ? Math.min(weight, round3((weight * Number(carat)) / 925)) : weight;
      const costPerGram = round2(avgCost[typeKey]);
      const cost = round2(refinedGrams * costPerGram);
      const profit = round2(price - cost);
      deduct[col] += refinedGrams;
      normalized.push({
        categoryId: cat.id,
        categoryType: 'ITEM',
        systemTypeId: cat.typeId,
        carat,
        weightGrams: refinedGrams,
        pricePerGram: ppg,
        price: round2(price),
        costPerGram,
        cost,
        profit,
        workshopShare: 0,
        originalGrams,
        refinedGrams,
      });
    } else {
      if (price <= 0) throw new AppError(400, `سعر عمل الورشة مطلوب لـ «${cat.name}»`);
      const workshopShare = item.workshopShare ?? 0;
      if (workshopShare > price) throw new AppError(400, 'نصيب الورشة أكبر من سعر العمل');
      normalized.push({
        categoryId: cat.id,
        categoryType: 'WORKSHOP',
        systemTypeId: null,
        carat: null,
        weightGrams: 0,
        pricePerGram: 0,
        price: round2(price),
        costPerGram: 0,
        cost: 0,
        workshopShare: round2(workshopShare),
        // ربح الورشة يُسجل فوراً للبيع المكتمل، ويُؤجل للمحجوز حتى الإتمام
        profit: status === 'RESERVED' ? 0 : round2(price - workshopShare),
      });
    }
    total += price;
  }

  let paid: number;
  if (status === 'RESERVED') {
    paid = round2(paidAmount ?? 0);
    if (paid >= total) {
      throw new AppError(400, 'المبلغ المدفوع يجب أن يكون أقل من الإجمالي في البيعة المحجوزة');
    }
  } else {
    paid = round2(total);
  }

  const sale = await prisma.$transaction(async (tx) => {
    if (deduct.menGrams > 0 || deduct.womenGrams > 0 || deduct.kasrGrams > 0) {
      // guarded atomic decrements — the WHERE clause enforces the balance
      // invariant so concurrent sales cannot oversell the same stock
      for (const [col, label] of [
        ['menGrams', 'الرجالي'],
        ['womenGrams', 'الحريمي'],
        ['kasrGrams', 'الكسر'],
      ] as const) {
        if (deduct[col] <= 0) continue;
        const guarded = await tx.branchSilver.updateMany({
          where: { branchId, [col]: { gte: deduct[col] } },
          data: { [col]: { decrement: deduct[col] }, updatedBy: req.user!.id },
        });
        if (guarded.count !== 1) {
          throw new AppError(400, `الرصيد غير كافٍ من الفضة ${label}`);
        }
      }
    }
    const s = await tx.sale.create({
      data: {
        branchId,
        userId: req.user!.id,
        total: round2(total),
        status,
        paidAmount: new Prisma.Decimal(paid),
        wasReserved: status === 'RESERVED',
        depositAmount: status === 'RESERVED' ? new Prisma.Decimal(paid) : null,
        customerName: customerName ?? null,
        customerPhone: customerPhone ?? null,
        reservationNote: reservationNote ?? null,
        paymentMethods,
        note: note ?? null,
        items: {
          create: normalized.map((n) => ({
            categoryId: n.categoryId,
            categoryType: n.categoryType,
            systemTypeId: n.systemTypeId,
            carat: n.carat,
            weightGrams: new Prisma.Decimal(n.weightGrams),
            pricePerGram: new Prisma.Decimal(n.pricePerGram),
            price: new Prisma.Decimal(n.price),
            costPerGram: new Prisma.Decimal(n.costPerGram),
            cost: new Prisma.Decimal(n.cost),
            profit: new Prisma.Decimal(n.profit),
            workshopShare: n.workshopShare != null ? new Prisma.Decimal(n.workshopShare) : undefined,
            manufacturer: n.manufacturer ?? null,
            weightPerBullion: n.weightPerBullion != null ? new Prisma.Decimal(n.weightPerBullion) : null,
            bullionCount: n.bullionCount ?? null,
            originalGrams: n.originalGrams != null ? new Prisma.Decimal(n.originalGrams) : null,
            refinedGrams: n.refinedGrams != null ? new Prisma.Decimal(n.refinedGrams) : null,
          })),
        },
      },
      include: {
        user: { select: { id: true, name: true } },
        items: { include: { category: true, systemType: true } },
      },
    });

    // خصم السبائك المباعة من مخزون الفرع ثم إعادة حساب رصيد السبائك المحيّف
    if (bullionToDeduct.length > 0) {
      for (const b of bullionToDeduct) {
        // guarded atomic decrement on count — the WHERE clause enforces the
        // availability check so concurrent bullion sales cannot double-sell
        const guarded = await tx.branchBullion.updateMany({
          where: { id: b.rowId, count: { gte: b.count } },
          data: { count: { decrement: b.count } },
        });
        if (guarded.count !== 1) {
          throw new AppError(400, 'رصيد السبائك غير كافٍ عند التنفيذ');
        }
        const row = await tx.branchBullion.findUnique({ where: { id: b.rowId } });
        if (!row) throw new AppError(400, 'رصيد السبائك غير كافٍ عند التنفيذ');
        if (row.count === 0) {
          await tx.branchBullion.delete({ where: { id: row.id } });
        } else {
          await tx.branchBullion.update({
            where: { id: row.id },
            data: { refinedGrams: new Prisma.Decimal(refineBullion(row.count * b.weight)) },
          });
        }
      }
      await syncBullionGrams(tx, branchId, req.user!.id);
    }
    return s;
  });

  const newSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (newSilver) emitToBranch(branchId, 'silver:updated', { silver: toSilverJson(newSilver) });
  if (bullionToDeduct.length > 0) emitToBranch(branchId, 'bullion:updated', { branchId });
  emitToBranch(branchId, 'sale:created', { sale: serializeSale(sale) });

  res.status(201).json({
    sale: serializeSale(sale),
    silver: newSilver ? toSilverJson(newSilver) : null,
  });
}

// تعديل بيعة — تصحيح خطأ الإدخال: الأصناف والأسعار والعميل والملاحظات.
// تُعلَّم البيعة بأنها "معدلة" ويُضبط رصيد الفضة بفروق الأوزان.
export async function editSale(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const saleId = Number(req.params.saleId);
  const { items, note, paymentMethods, paidAmount, customerName, customerPhone, reservationNote } =
    req.body as EditSaleInput;

  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    include: { items: { include: { category: true, systemType: true } } },
  });
  if (!sale || sale.branchId !== branchId) throw new AppError(404, 'البيعة غير موجودة');
  if (sale.status === 'RETURNED') throw new AppError(400, 'لا يمكن تعديل بيعة مرتجعة');
  if (sale.items.some((i) => i.returned)) throw new AppError(400, 'لا يمكن تعديل بيعة بها منتجات مرتجعة');
  if (sale.items.some((i) => i.categoryType === 'BULLION') || items.some((i) => i.kind === 'BULLION')) {
    throw new AppError(400, 'لا يمكن تعديل بيعة تحتوي سبائك — يمكن إرجاعها');
  }

  const branch = await prisma.branch.findUnique({
    where: { id: branchId },
  });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  const categoryIds = [...new Set(items.flatMap((i) => (i.kind === 'BULLION' ? [] : [i.categoryId])))];
  const categories = await prisma.category.findMany({
    where: { id: { in: categoryIds } },
    include: { type: true },
  });
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const [avgMen, avgWomen, avgKasr] = await Promise.all([
    computeAvgCostByType(branchId, 'MEN'),
    computeAvgCostByType(branchId, 'WOMEN'),
    computeAvgCostByType(branchId, 'KASR'),
  ]);
  const avgCost: Record<string, number> = { MEN: avgMen, WOMEN: avgWomen, KASR: avgKasr };

  const deduct = { menGrams: 0, womenGrams: 0, kasrGrams: 0 };
  let total = 0;
  const normalized: Array<{
    id?: number;
    categoryId: number;
    categoryType: 'ITEM' | 'WORKSHOP';
    systemTypeId: number | null;
    carat: string | null;
    weightGrams: number;
    pricePerGram: number;
    price: number;
    costPerGram: number;
    cost: number;
    profit: number;
    workshopShare?: number;
    originalGrams?: number;
    refinedGrams?: number;
  }> = [];

  for (const item of items) {
    // سبائك مرفوضة في التعديل — خذلت أعلاه، لكن نضيق النوع هنا لسلامة المترجم
    if (item.kind === 'BULLION') continue;
    const cat = catMap.get(item.categoryId);
    if (!cat) throw new AppError(400, `الصنف #${item.categoryId} غير موجود`);

    let weight = item.weightGrams ?? 0;
    let ppg = item.pricePerGram ?? 0;
    let price = item.price;

    if (cat.categoryType === 'ITEM') {
      if (!cat.type?.slug) throw new AppError(400, `الصنف ${cat.name} بدون نوع فئة`);
      if (cat.soldByWeight) {
        if (weight <= 0) throw new AppError(400, `الوزن مطلوب للصنف «${cat.name}»`);
        if (ppg <= 0) throw new AppError(400, `سعر الجرام مطلوب للصنف «${cat.name}»`);
        if (price <= 0) price = round2(weight * ppg);
      } else {
        weight = 0;
        ppg = 0;
      }
      const col = SILVER_COLUMN[cat.type.slug];
      if (!col) throw new AppError(400, `نوع الفئة غير مدعوم للنظام: ${cat.type.slug}`);
      const typeKey = cat.type.slug === 'women' ? 'WOMEN' : cat.type.slug === 'not-specific' ? 'KASR' : 'MEN';
      const carat = item.carat ?? null;
      const originalGrams = cat.soldByWeight ? weight : 0;
      const refinedGrams = cat.soldByWeight && carat && carat !== '925' ? Math.min(weight, round3((weight * Number(carat)) / 925)) : weight;
      const costPerGram = round2(avgCost[typeKey]);
      const cost = round2(refinedGrams * costPerGram);
      const profit = round2(price - cost);
      deduct[col] += refinedGrams;
      normalized.push({
        id: item.id,
        categoryId: cat.id,
        categoryType: 'ITEM',
        systemTypeId: cat.typeId,
        carat,
        weightGrams: refinedGrams,
        pricePerGram: ppg,
        price: round2(price),
        costPerGram,
        cost,
        profit,
        workshopShare: 0,
        originalGrams,
        refinedGrams,
      });
    } else {
      if (price <= 0) throw new AppError(400, `سعر عمل الورشة مطلوب لـ «${cat.name}»`);
      const workshopShare = item.workshopShare ?? 0;
      if (workshopShare > price) throw new AppError(400, 'نصيب الورشة أكبر من سعر العمل');
      normalized.push({
        id: item.id,
        categoryId: cat.id,
        categoryType: 'WORKSHOP',
        systemTypeId: null,
        carat: null,
        weightGrams: 0,
        pricePerGram: 0,
        price: round2(price),
        costPerGram: 0,
        cost: 0,
        workshopShare: round2(workshopShare),
        profit: sale.status === 'RESERVED' ? 0 : round2(price - workshopShare),
      });
    }
    total += price;
  }
  total = round2(total);

  const old = { menGrams: 0, womenGrams: 0, kasrGrams: 0 };
  for (const it of sale.items) {
    if (it.categoryType !== 'ITEM') continue;
    const col = SILVER_COLUMN[it.systemType?.slug ?? ''];
    if (col) old[col] += it.weightGrams.toNumber();
  }

  const delta = {
    menGrams: round3(deduct.menGrams - old.menGrams),
    womenGrams: round3(deduct.womenGrams - old.womenGrams),
    kasrGrams: round3(deduct.kasrGrams - old.kasrGrams),
  };

  let paid: number;
  if (sale.status === 'RESERVED') {
    paid = round2(paidAmount ?? sale.paidAmount.toNumber());
    if (paid >= total) {
      throw new AppError(400, 'المبلغ المدفوع يجب أن يكون أقل من الإجمالي في البيعة المحجوزة');
    }
  } else {
    paid = total;
  }

  const oldItemIds = new Set(sale.items.map((i) => i.id));
  const incomingIds = new Set(normalized.filter((n) => n.id != null).map((n) => n.id!));
  for (const id of incomingIds) {
    if (!oldItemIds.has(id)) throw new AppError(400, 'عنصر غير تابع لهذه البيعة');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const toDelete = [...oldItemIds].filter((id) => !incomingIds.has(id));
    if (toDelete.length) {
      await tx.saleItem.deleteMany({ where: { id: { in: toDelete } } });
    }

    for (const n of normalized) {
      const data = {
        categoryId: n.categoryId,
        categoryType: n.categoryType,
        systemTypeId: n.systemTypeId,
        carat: n.carat,
        weightGrams: new Prisma.Decimal(n.weightGrams),
        pricePerGram: new Prisma.Decimal(n.pricePerGram),
        price: new Prisma.Decimal(n.price),
        costPerGram: new Prisma.Decimal(n.costPerGram),
        cost: new Prisma.Decimal(n.cost),
        profit: new Prisma.Decimal(n.profit),
        workshopShare: n.workshopShare != null ? new Prisma.Decimal(n.workshopShare) : undefined,
        originalGrams: n.originalGrams != null ? new Prisma.Decimal(n.originalGrams) : undefined,
        refinedGrams: n.refinedGrams != null ? new Prisma.Decimal(n.refinedGrams) : undefined,
      };
      if (n.id != null) {
        await tx.saleItem.update({ where: { id: n.id }, data });
      } else {
        await tx.saleItem.create({ data: { ...data, saleId } });
      }
    }

    const u = await tx.sale.update({
      where: { id: saleId },
      data: {
        total: new Prisma.Decimal(total),
        paidAmount: new Prisma.Decimal(paid),
        ...(sale.status === 'RESERVED' ? { depositAmount: new Prisma.Decimal(paid) } : {}),
        customerName: customerName ?? null,
        customerPhone: customerPhone ?? null,
        reservationNote: sale.status === 'RESERVED' ? (reservationNote ?? null) : sale.reservationNote,
        paymentMethods,
        note: note ?? null,
        editedAt: new Date(),
        editedBy: req.user!.id,
      },
      include: {
        user: { select: { id: true, name: true } },
        items: { include: { category: true, systemType: true } },
      },
    });

    if (delta.menGrams !== 0 || delta.womenGrams !== 0 || delta.kasrGrams !== 0) {
      // guarded atomic adjustments — positive delta deducts (with an atomic
      // sufficiency guard), negative delta restores weight back
      for (const [col, label] of [
        ['menGrams', 'الرجالي'],
        ['womenGrams', 'الحريمي'],
        ['kasrGrams', 'الكسر'],
      ] as const) {
        const d = delta[col];
        if (d === 0) continue;
        if (d > 0) {
          const guarded = await tx.branchSilver.updateMany({
            where: { branchId, [col]: { gte: d } },
            data: { [col]: { decrement: d }, updatedBy: req.user!.id },
          });
          if (guarded.count !== 1) {
            throw new AppError(400, `الرصيد غير كافٍ من الفضة ${label}`);
          }
        } else {
          await tx.branchSilver.update({
            where: { branchId },
            data: { [col]: { increment: -d }, updatedBy: req.user!.id },
          });
        }
      }
    }
    return u;
  });

  const newSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (newSilver) emitToBranch(branchId, 'silver:updated', { silver: toSilverJson(newSilver) });
  emitToBranch(branchId, 'sale:updated', { sale: serializeSale(updated), silver: newSilver ? toSilverJson(newSilver) : null });

  res.json({ sale: serializeSale(updated), silver: newSilver ? toSilverJson(newSilver) : null });
}

export async function listSales(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const status = req.query.status as string | undefined;
  const where = {
    branchId,
    ...createdAtRange(from, to),
    ...(status ? { status } : {}),
  };

  const [total, items, completions, completionTotal] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        user: { select: { id: true, name: true } },
        items: { include: { category: true, systemType: true } },
      },
    }),
    prisma.sale.findMany({
      where: {
        branchId,
        wasReserved: true,
        status: 'COMPLETE',
        completedAt: createdAtRange(from, to).createdAt,
      },
      orderBy: { completedAt: 'desc' },
      include: {
        user: { select: { id: true, name: true } },
        items: { include: { category: true, systemType: true } },
      },
    }),
    prisma.sale.count({
      where: {
        branchId,
        wasReserved: true,
        status: 'COMPLETE',
        completedAt: createdAtRange(from, to).createdAt,
      },
    }),
  ]);

  res.json({
    items: items.map(serializeSale),
    completions: completions.map(serializeSale),
    pagination: { page, limit, total, pages: Math.ceil(total / limit), completionTotal },
  });
}

// قائمة الحجوزات المعلقة — فواتير حالة RESERVED فقط مع بحث بالاسم أو الهاتف
export async function listReservations(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;
  const search = (req.query.search as string | undefined)?.trim();

  const where: Prisma.SaleWhereInput = {
    branchId,
    status: 'RESERVED',
  };
  if (search) {
    where.OR = [
      { customerName: { contains: search } },
      { customerPhone: { contains: search } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        user: { select: { id: true, name: true } },
        items: { include: { category: true, systemType: true } },
      },
    }),
  ]);

  res.json({
    items: items.map(serializeSale),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

// قائمة المرتجعات — فواتير مرتجعة بالكامل أو بها منتجات مرتجعة
export async function listReturns(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;

  const where: Prisma.SaleWhereInput = {
    branchId,
    ...createdAtRange(from, to),
    OR: [{ status: 'RETURNED' }, { items: { some: { returned: true } } }],
  };

  const [total, items] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        user: { select: { id: true, name: true } },
        items: { include: { category: true, systemType: true } },
      },
    }),
  ]);

  res.json({
    items: items.map(serializeSale),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

// إتمام حجز — يسدّد العميل المتبقي ويُسجَّل كدفعة "باقي حساب" على يوم الإتمام
export async function completeReservation(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const saleId = Number(req.params.saleId);
  const { note } = req.body as CompleteReservationInput;

  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    include: { items: { include: { category: true, systemType: true } } },
  });
  if (!sale || sale.branchId !== branchId) throw new AppError(404, 'البيعة غير موجودة');
  if (sale.status !== 'RESERVED') throw new AppError(400, 'هذه البيعة ليست محجوزة');

  const total = sale.total.toNumber();
  const paid = sale.paidAmount.toNumber();
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
  if (balance <= 0) throw new AppError(400, 'لا يوجد مبلغ متبقي على هذا الحجز');

  const updated = await prisma.$transaction(async (tx) => {
    // تسجيل ربح الورشة للمحجوز عند الإتمام (price − workshopShare)
    for (const wi of sale.items) {
      if (wi.categoryType !== 'WORKSHOP' || wi.returned || wi.workshopShare == null) continue;
      const realized = Math.max(0, round2(wi.price.toNumber() - wi.workshopShare.toNumber()));
      await tx.saleItem.update({
        where: { id: wi.id },
        data: { profit: new Prisma.Decimal(realized) },
      });
    }
    return tx.sale.update({
      where: { id: saleId },
      data: {
        status: 'COMPLETE',
        paidAmount: new Prisma.Decimal(total),
        completedAt: new Date(),
        completedBy: req.user!.id,
        note: note ?? sale.note,
      },
      include: {
        user: { select: { id: true, name: true } },
        items: { include: { category: true, systemType: true } },
      },
    });
  });

  emitToBranch(branchId, 'sale:completed', { sale: serializeSale(updated), balance });

  res.json({ sale: serializeSale(updated), balance });
}

// إرجاع فاتورة كاملة — استرجاع وزن الفضة من المخزون حسب النوع
export async function returnSale(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const saleId = Number(req.params.saleId);
  const { reason } = req.body as ReturnSaleInput;

  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    include: { items: { include: { category: true, systemType: true } } },
  });
  if (!sale || sale.branchId !== branchId) throw new AppError(404, 'البيعة غير موجودة');
  if (sale.status === 'RETURNED') throw new AppError(400, 'هذه البيعة مرتجعة بالفعل');

  const branchSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (!branchSilver) throw new AppError(400, 'لا توجد أرصدة فضة لهذا الفرع');

  const restore = { menGrams: 0, womenGrams: 0, kasrGrams: 0 };
  for (const item of sale.items) {
    if (item.categoryType !== 'ITEM' || item.returned) continue;
    const col = SILVER_COLUMN[item.systemType?.slug ?? ''];
    if (col) restore[col] += item.weightGrams.toNumber();
  }

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.sale.update({
      where: { id: saleId },
      data: {
        status: 'RETURNED',
        returnReason: reason ?? null,
        returnedAt: new Date(),
        returnedBy: req.user!.id,
        items: {
          updateMany: {
            where: { returned: false },
            data: { returned: true, returnReason: reason ?? null, returnedAt: new Date() },
          },
        },
      },
      include: {
        user: { select: { id: true, name: true } },
        items: { include: { category: true, systemType: true } },
      },
    });

    await tx.branchSilver.update({
      where: { branchId },
      data: {
        menGrams: { increment: restore.menGrams },
        womenGrams: { increment: restore.womenGrams },
        kasrGrams: { increment: restore.kasrGrams },
        updatedBy: req.user!.id,
      },
    });

    // إرجاع السبائك — استعادة العدد والوزن الأصلي في مخزون الفرع وإعادة حساب الرصيد المحيّف
    let bullionRestored = false;
    for (const item of sale.items) {
      if (item.categoryType !== 'BULLION' || item.returned || !item.manufacturer || !item.weightPerBullion || !item.bullionCount) {
        continue;
      }
      const weight = roundWeight(item.weightPerBullion.toNumber());
      const existing = await tx.branchBullion.findFirst({
        where: { branchId, manufacturer: item.manufacturer, weightPerBullion: weight },
      });
      const newCount = (existing?.count ?? 0) + item.bullionCount;
      if (existing) {
        await tx.branchBullion.update({
          where: { id: existing.id },
          data: { count: newCount, refinedGrams: new Prisma.Decimal(refineBullion(newCount * weight)) },
        });
      } else {
        await tx.branchBullion.create({
          data: {
            branchId,
            manufacturer: item.manufacturer,
            weightPerBullion: new Prisma.Decimal(weight),
            count: newCount,
            refinedGrams: new Prisma.Decimal(refineBullion(newCount * weight)),
          },
        });
      }
      bullionRestored = true;
    }
    if (bullionRestored) await syncBullionGrams(tx, branchId, req.user!.id);
    return u;
  });

  const newSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (newSilver) emitToBranch(branchId, 'silver:updated', { silver: toSilverJson(newSilver) });
  emitToBranch(branchId, 'bullion:updated', { branchId });
  emitToBranch(branchId, 'sale:returned', { sale: serializeSale(updated), silver: newSilver ? toSilverJson(newSilver) : null });

  res.json({ sale: serializeSale(updated), silver: newSilver ? toSilverJson(newSilver) : null });
}

// إرجاع منتج معين من الفاتورة — استرجاع وزنه وتقليل الإجمالي والمبلغ المدفوع
export async function returnSaleItem(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const saleId = Number(req.params.saleId);
  const itemId = Number(req.params.itemId);
  const { reason } = req.body as ReturnSaleInput;

  const item = await prisma.saleItem.findUnique({
    where: { id: itemId },
    include: { sale: true, category: true, systemType: true },
  });
  if (!item || item.sale.branchId !== branchId) throw new AppError(404, 'المنتج غير موجود');
  if (item.returned) throw new AppError(400, 'هذا المنتج مرتجع بالفعل');
  if (item.sale.status === 'RETURNED') throw new AppError(400, 'هذه البيعة مرتجعة بالفعل');

  const branchSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (!branchSilver) throw new AppError(400, 'لا توجد أرصدة فضة لهذا الفرع');

  const weight = item.categoryType === 'ITEM' ? item.weightGrams.toNumber() : 0;
  const col = item.categoryType === 'ITEM' ? SILVER_COLUMN[item.systemType?.slug ?? ''] : null;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.saleItem.update({
      where: { id: itemId },
      data: { returned: true, returnReason: reason ?? null, returnedAt: new Date() },
    });

    const sale = await tx.sale.findUnique({
      where: { id: saleId },
      include: { items: true },
    });
    if (!sale) throw new AppError(404, 'البيعة غير موجودة');

    const newTotal = Math.max(0, sale.total.toNumber() - item.price.toNumber());
    const newPaid = Math.max(0, sale.paidAmount.toNumber() - item.price.toNumber());
    const allReturned = sale.items.every((x) => x.returned);

    const u = await tx.sale.update({
      where: { id: saleId },
      data: {
        total: new Prisma.Decimal(round2(newTotal)),
        paidAmount: new Prisma.Decimal(round2(newPaid)),
        ...(allReturned
          ? {
              status: 'RETURNED',
              returnReason: reason ?? null,
              returnedAt: new Date(),
              returnedBy: req.user!.id,
            }
          : {}),
      },
      include: {
        user: { select: { id: true, name: true } },
        items: { include: { category: true, systemType: true } },
      },
    });

    if (col && weight > 0) {
      await tx.branchSilver.update({
        where: { branchId },
        data: {
          [col]: { increment: weight },
          updatedBy: req.user!.id,
        },
      });
    }

    // إرجاع سبيكة مفردة — استعادة العدد والوزن الأصلي وإعادة حساب الرصيد المحيّف
    if (item.categoryType === 'BULLION' && item.manufacturer && item.weightPerBullion && item.bullionCount) {
      const w = roundWeight(item.weightPerBullion.toNumber());
      const existing = await tx.branchBullion.findFirst({
        where: { branchId, manufacturer: item.manufacturer, weightPerBullion: w },
      });
      const newCount = (existing?.count ?? 0) + item.bullionCount;
      if (existing) {
        await tx.branchBullion.update({
          where: { id: existing.id },
          data: { count: newCount, refinedGrams: new Prisma.Decimal(refineBullion(newCount * w)) },
        });
      } else {
        await tx.branchBullion.create({
          data: {
            branchId,
            manufacturer: item.manufacturer,
            weightPerBullion: new Prisma.Decimal(w),
            count: newCount,
            refinedGrams: new Prisma.Decimal(refineBullion(newCount * w)),
          },
        });
      }
      await syncBullionGrams(tx, branchId, req.user!.id);
    }
    return u;
  });

  const newSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (newSilver) emitToBranch(branchId, 'silver:updated', { silver: toSilverJson(newSilver) });
  emitToBranch(branchId, 'bullion:updated', { branchId });
  emitToBranch(branchId, 'sale:returned', { sale: serializeSale(updated), silver: newSilver ? toSilverJson(newSilver) : null });

  res.json({ sale: serializeSale(updated), silver: newSilver ? toSilverJson(newSilver) : null });
}