import type { Request, Response } from 'express';
import { Prisma, SaleStatus, SilverType } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { resilientTransaction } from '../../lib/prisma.js';
import { emitToBranch } from '../../lib/socket.js';
import { round2, round3, round4, refineWeight, refineBullion, moveSilver, getAvgCostByType } from '../../lib/silver.js';

const SALE_INCLUDE = {
  cashier: { select: { id: true, name: true } },
  payments: true,
  saleReturns: true,
  saleItems: {
    include: {
      bullionLine: { include: { bullionType: true } },
      category: { include: { type: { select: { slug: true } } } },
    },
  },
} satisfies Prisma.SaleInclude;

type PaymentMethod = 'CASH' | 'CARD' | 'WALLET' | 'TRANSFER';

/** توزيع مبلغ على طرق الدفع المختارة بالتساوي، والباقي على آخر طريقة */
function splitPayments(
  methods: PaymentMethod[],
  amount: number,
): Array<{ paymentMethod: PaymentMethod; amount: number }> {
  const parts = methods
    .slice(0, Math.max(1, methods.length))
    .map((m) => ({ paymentMethod: m, amount: round2(amount / Math.max(1, methods.length)) }));
  const sum = round2(parts.reduce((a, p) => a + p.amount, 0));
  const diff = round2(amount - sum);
  if (parts.length && diff !== 0) {
    parts[parts.length - 1].amount = round2(parts[parts.length - 1].amount + diff);
  }
  return parts.filter((p) => p.amount > 0);
}

/** بث التحديث اللحظي لأرصدة الفضة المتأثرة إلى الفرع (الأدمن في غرف كل الفروع فيستقبلها أيضًا) */
async function broadcastSilverStocks(branchId: number, types: ReadonlySet<string>): Promise<void> {
  if (types.size === 0) return;
  const stocks = await prisma.silverStock.findMany({ where: { branchId } });
  for (const s of stocks) {
    if (types.has(s.type)) {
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

interface PaymentLike {
  id: number;
  method: PaymentMethod;
  amount: Prisma.Decimal;
}

interface ReturnLike {
  id: number;
  reason: string;
  returnedAt: Date;
  amount: Prisma.Decimal;
}

interface BullionLineLike {
  bullionTypeId: number | null;
  weightPerBullion: Prisma.Decimal;
  count: number;
  originalGrams: Prisma.Decimal;
  refinedGrams: Prisma.Decimal;
  bullionType?: { name: string } | null;
}

interface ItemLike {
  id: number;
  categoryId: number | null;
  category?:
    | { id: number; name: string; soldByWeight: boolean; type: { slug: string } | null }
    | null;
  itemName: string;
  itemType: SilverType | null;
  quantity: number;
  carat: Prisma.Decimal | null;
  originalGrams: Prisma.Decimal | null;
  weightGrams: Prisma.Decimal | null;
  unitPrice: Prisma.Decimal;
  total: Prisma.Decimal;
  costPerGram: Prisma.Decimal;
  cost: Prisma.Decimal;
  profit: Prisma.Decimal;
  workshopShare: Prisma.Decimal | null;
  returned: boolean;
  bullionLine: BullionLineLike | null;
}

interface SaleLike {
  id: number;
  branchId: number;
  cashierId: number;
  saleDate: Date;
  totalAmount: Prisma.Decimal;
  status: 'RESERVED' | 'COMPLETED' | 'RETURNED';
  note: string | null;
  depositAmount: Prisma.Decimal | null;
  completedAt: Date | null;
  completedBy: number | null;
  editedAt?: Date | null;
  editedBy?: number | null;
  editReason?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  reservationNote?: string | null;
  wasReserved?: boolean;
  cashier?: { id: number; name: string } | null;
  payments: PaymentLike[];
  saleReturns: ReturnLike[];
  saleItems: ItemLike[];
}

export function serializeSale(s: SaleLike) {
  const paid = s.payments.reduce((a, p) => a + p.amount.toNumber(), 0);
  const lastReturn = s.saleReturns.length ? s.saleReturns[s.saleReturns.length - 1] : null;
  const returnReasons = [...new Set(s.saleReturns.map((r) => r.reason).filter((x): x is string => Boolean(x)))];
  return {
    id: s.id,
    userId: s.cashierId,
    user: s.cashier ?? null,
    branchId: s.branchId,
    cashierId: s.cashierId,
    saleDate: s.saleDate,
    createdAt: s.saleDate,
    total: s.totalAmount.toNumber(),
    totalAmount: s.totalAmount.toNumber(),
    status: s.status,
    note: s.note ?? null,
    customerName: s.customerName ?? null,
    customerPhone: s.customerPhone ?? null,
    reservationNote: s.reservationNote ?? null,
    wasReserved: s.wasReserved ?? s.status === 'RESERVED',
    paidAmount: round2(paid),
    depositAmount: s.depositAmount?.toNumber() ?? null,
    remainingAmount: s.status === 'RESERVED' ? round2(s.totalAmount.toNumber() - paid) : 0,
    completedAt: s.completedAt,
    completedBy: s.completedBy,
    editedAt: s.editedAt ?? null,
    editedBy: s.editedBy ?? null,
    editReason: s.editReason ?? null,
    returnReason: returnReasons.length ? returnReasons.join('، ') : null,
    returnedAt: lastReturn?.returnedAt ?? null,
    returnedBy: null,
    paymentMethods: s.payments.map((p) => p.method),
    payments: s.payments.map((p) => ({
      id: p.id,
      paymentMethod: p.method,
      amount: p.amount.toNumber(),
    })),
    returns: s.saleReturns.map((r) => ({
      id: r.id,
      reason: r.reason,
      returnedAt: r.returnedAt,
      amount: r.amount?.toNumber() ?? 0,
    })),
    items: s.saleItems.map((i) => {
      const isBullion = i.itemType === SilverType.BULLION;
      const category = isBullion
        ? {
            id: null,
            name: i.bullionLine?.bullionType?.name ?? i.itemName,
            categoryType: 'BULLION',
            soldByWeight: true,
          }
        : i.category
          ? {
              id: i.category.id,
              name: i.category.name,
              categoryType: i.category.type?.slug === 'workshop' ? 'WORKSHOP' : 'ITEM',
              soldByWeight: i.category.soldByWeight,
            }
          : {
              id: null,
              name: i.itemName,
              categoryType: i.itemType ? 'ITEM' : 'WORKSHOP',
              soldByWeight: true,
            };
      return {
        id: i.id,
        categoryId: i.categoryId,
        category,
        itemName: i.itemName,
        itemType: i.itemType,
        quantity: i.quantity,
        carat: i.carat?.toNumber() ?? null,
        originalGrams: i.originalGrams?.toNumber() ?? null,
        weightGrams: i.weightGrams?.toNumber() ?? null,
        unitPrice: i.unitPrice.toNumber(),
        price: i.total.toNumber(),
        // سعر الجرام الحقيقي لحظة البيعة: إجمالي السطر ÷ الوزن الخام (يُعرض كما أُدخل)
        // data قديمًا كان يخزّن unit_price = سعر القطعة كاملًا، فلذلك نحسبه من السعر/الوزن
        // حتى يصحح العرض للبيعات السابقة والجديدة معًا ولا يعود "سعر الجرام" = قيمة البيعة.
        pricePerGram:
          i.itemType && i.itemType !== SilverType.BULLION
            ? (() => {
                const grams = i.originalGrams?.toNumber() ?? i.weightGrams?.toNumber() ?? 0;
                return grams > 0 ? round2(i.total.toNumber() / grams) : i.unitPrice.toNumber();
              })()
            : i.unitPrice.toNumber(),
        total: i.total.toNumber(),
        costPerGram: i.costPerGram.toNumber(),
        cost: i.cost.toNumber(),
        profit: i.profit.toNumber(),
        workshopShare: i.workshopShare?.toNumber() ?? null,
        returned: i.returned,
        bullionTypeId: i.bullionLine?.bullionTypeId ?? null,
        bullionTypeName: i.bullionLine?.bullionType?.name ?? null,
        weightPerBullion: i.bullionLine?.weightPerBullion.toNumber() ?? null,
        bullionCount: i.bullionLine?.count ?? null,
        returnReason: null,
        returnedAt: null,
        systemType: null,
        bullion: i.bullionLine
          ? {
              bullionTypeId: i.bullionLine.bullionTypeId,
              bullionTypeName: i.bullionLine.bullionType?.name ?? null,
              weightPerBullion: i.bullionLine.weightPerBullion.toNumber(),
              count: i.bullionLine.count,
              originalGrams: i.bullionLine.originalGrams.toNumber(),
              refinedGrams: i.bullionLine.refinedGrams.toNumber(),
            }
          : null,
      };
    }),
  };
}

// ═══════════════════════════ إنشاء بيعة ═══════════════════════════

interface NormItem {
  categoryId: number | null;
  itemName: string;
  itemType: SilverType | null;
  quantity: number;
  carat: number | null;
  originalGrams: number | null;
  refinedGrams: number | null;
  unitPrice: number;
  lineTotal: number;
  /** تكلفة القطعة وقت البيع — للبيع بالقطعة (وزن صفر) */
  costPrice: number | null;
  workshopShare: number | null;
  isBullion: boolean;
  bullion?: {
    bullionTypeId: number;
    weightPerBullion: number;
    originalGrams: number;
    refinedGrams: number;
  };
}

export async function createSale(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const body = req.body as {
    status?: 'COMPLETED' | 'RESERVED';
    items: Array<{
      categoryId?: number | null;
      itemName: string;
      itemType?: SilverType | null;
      quantity: number;
      carat?: number | null;
      weightGrams?: number | null;
      unitPrice: number;
      pricePerGram?: number | null;
      /** السعر الإجمالي المُدخل يدويًا — إن وُجد لا يُعاد حسابه من الوزن×سعر الجرام */
      price?: number | null;
      /** تكلفة القطعة وقت البيع — للبيع بالقطعة (وزن صفر) */
      costPrice?: number | null;
      workshopShare?: number | null;
      bullion?: { bullionTypeId: number; weightPerBullion: number };
    }>;
    payments: Array<{ paymentMethod: PaymentMethod; amount: number }>;
    note?: string;
    customerName?: string;
    customerPhone?: string;
    reservationNote?: string;
  };

  const status = body.status ?? 'COMPLETED';

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');
  if (!body.items?.length) throw new AppError(400, 'يجب إضافة صنف واحد على الأقل');
  if (status !== 'RESERVED' && !body.payments?.length) throw new AppError(400, 'يجب تحديد طريقة دفع واحدة على الأقل');

  // ── تطبيع الأسطر وحساب الإجمالي ──
  let total = 0;

  const bullionTypeIds = [...new Set(body.items.filter((it) => it.itemType === SilverType.BULLION && it.bullion?.bullionTypeId).map((it) => Number(it.bullion!.bullionTypeId)))];
  const bullionTypeMap = new Map<number, string>();
  if (bullionTypeIds.length) {
    const types = await prisma.bullionType.findMany({ where: { id: { in: bullionTypeIds } } });
    for (const t of types) bullionTypeMap.set(t.id, t.name);
  }

  const normalized: NormItem[] = body.items.map((it) => {
    const quantity = Math.trunc(Number(it.quantity));
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new AppError(400, `الكمية غير صالحة للصنف «${it.itemName}»`);
    }
    const unitPriceInput = Number(it.unitPrice);
    if (!(unitPriceInput > 0)) throw new AppError(400, `سعر الوحدة غير صالح للصنف «${it.itemName}»`);
    const unitPrice = round2(unitPriceInput);

    // سبائك — تُسعَّر على الوزن الأصلي وتخصم محيَّفة من رصيد BULLION
    if (it.itemType === SilverType.BULLION) {
      if (!it.bullion) throw new AppError(400, `بيانات السبيكة مطلوبة لـ «${it.itemName}»`);
      if (!Number.isInteger(Number(it.bullion.bullionTypeId)) || Number(it.bullion.bullionTypeId) <= 0) throw new AppError(400, 'نوع السبيكة غير صالح');
      const w = round3(Number(it.bullion.weightPerBullion));
      if (w <= 0) throw new AppError(400, 'وزن السبيكة غير صالح');
      const original = round3(w * quantity);
      const refined = refineBullion(original);
      // السعر الإجمالي: المُدخل يدويًا هو المرجع، وإلا يُحسب على سعر الجرام غير المقرب
      // ليطابق حساب الواجهة round2(original × g)
      const lineTotal =
        it.price != null ? round2(Number(it.price)) : round2(unitPriceInput * original);
      total += lineTotal;

      const btName = bullionTypeMap.get(Number(it.bullion.bullionTypeId)) ?? 'سبائك';
      return {
        categoryId: it.categoryId ?? null,
        itemName: `سبائك ${btName} (${w}جم)`,
        itemType: SilverType.BULLION,
        quantity,
        carat: 999,
        originalGrams: original,
        refinedGrams: refined,
        unitPrice,
        lineTotal,
        workshopShare: null,
        isBullion: true,
        bullion: {
          bullionTypeId: Number(it.bullion.bullionTypeId),
          weightPerBullion: w,
          originalGrams: original,
          refinedGrams: refined,
        },
        costPrice: null,
      };
    }

    // صنف فضة موزون — يُخزَّن سعر الجرام الحقيقي لحظة البيع والسطر = سعر الجرام × الوزن الخام
    // ليطابق حساب الواجهة round2(weight × pricePerGram) في الكارت والسجل بعد الحفظ.
    if (it.itemType) {
      const raw = round3(Number(it.weightGrams ?? 0));
      if (raw <= 0 && it.costPrice == null) {
        throw new AppError(400, `الوزن بالجرام مطلوب للصنف «${it.itemName}»`);
      }
      if (raw <= 0) {
        // بيع بالقطعة — وزن صفر، التكلفة صريحة وقت البيع، والإجمالي المُدخل يدويًا هو المرجع
        const costPrice = round2(Number(it.costPrice));
        const lineTotal =
          it.price != null ? round2(Number(it.price)) : round2(unitPrice * quantity);
        total += lineTotal;
        return {
          categoryId: it.categoryId ?? null,
          itemName: it.itemName,
          itemType: it.itemType,
          quantity,
          carat: null,
          originalGrams: null,
          refinedGrams: 0,
          unitPrice,
          lineTotal,
          costPrice,
          workshopShare: null,
          isBullion: false,
        };
      }
      const refined = it.carat != null ? refineWeight(raw * quantity, Number(it.carat)) : round3(raw * quantity);
      // سعر الجرام الحقيقي لحظة البيع: من pricePerGram الصريح، وإلا يُشتق من سعر السطر ÷ الوزن الخام
      const ppgInput = Number(it.pricePerGram ?? 0);
      const ppg =
        ppgInput > 0
          ? round2(ppgInput)
          : round2(unitPriceInput / (raw * quantity));
      // السطر = الإجمالي المُدخل يدويًا، وإلا = سعر الجرام × الوزن الخام (يطابق الواجهة)
      const lineTotal =
        it.price != null ? round2(Number(it.price)) : round2(ppg * raw * quantity);
      total += lineTotal;
      return {
        categoryId: it.categoryId ?? null,
        itemName: it.itemName,
        itemType: it.itemType,
        quantity,
        carat: it.carat != null ? Number(it.carat) : null,
        originalGrams: round3(raw * quantity),
        refinedGrams: refined,
        unitPrice: ppg,
        lineTotal,
        costPrice: null,
        workshopShare: null,
        isBullion: false,
      };
    }

    // عمل ورشة / قطعة بلا وزن — unitPrice = سعر القطعة، والإجمالي المُدخل يدويًا هو المرجع
    const lineTotal =
      it.price != null ? round2(Number(it.price)) : round2(unitPrice * quantity);
    total += lineTotal;
    return {
      categoryId: it.categoryId ?? null,
      itemName: it.itemName,
      itemType: null,
      quantity,
      carat: null,
      originalGrams: null,
      refinedGrams: null,
      unitPrice,
      lineTotal,
      costPrice: null,
      workshopShare: it.workshopShare != null ? round2(Number(it.workshopShare)) : null,
      isBullion: false,
    };
  });

  total = round2(total);

  // ── قواعد الدفع حسب الحالة ──
  const paidSum = round2(body.payments.reduce((a, p) => a + Number(p.amount), 0));
  for (const p of body.payments) {
    if (!(Number(p.amount) >= 0)) throw new AppError(400, 'قيمة الدفعة غير صالحة');
  }
  if (status === 'RESERVED') {
    if (paidSum >= total) {
      throw new AppError(400, `في الحجز يجب أن يكون المدفوع أقل من الإجمالي (${total}) — ويمكن تركه صفرًا (حجز بدون عربون)`);
    }
  } else if (Math.abs(paidSum - total) > 0.009) {
    throw new AppError(400, `إجمالي الدفعات (${paidSum}) لا يساوي إجمالي البيعة (${total}) — راجع طرق الدفع والمبالغ`);
  }

  const affectedSilver = new Set<string>();
  let bullionTouched = false;

  const sale = await resilientTransaction(async (tx) => {
    const created = await tx.sale.create({
      data: {
        branchId,
        cashierId: req.user!.id,
        totalAmount: new Prisma.Decimal(total),
        status,
        note: body.note ?? null,
        customerName: body.customerName?.trim() || null,
        customerPhone: body.customerPhone?.trim() || null,
        reservationNote: status === 'RESERVED' ? body.reservationNote?.trim() || null : null,
        wasReserved: status === 'RESERVED',
        ...(status === 'RESERVED' ? { depositAmount: new Prisma.Decimal(paidSum) } : {}),
      },
    });

    for (const n of normalized) {
      // snapshot التكلفة اللحظية من متوسط النوع — ما عدا بيع القطعة حيث التكلفة صريحة
      const avg = n.itemType ? await getAvgCostByType(tx, branchId, n.itemType) : 0;
      const costPerGram = round2(avg);
      const refined = n.refinedGrams ?? 0;
      let cost = 0;
      let profit = 0;

      if (n.costPrice != null && refined <= 0) {
        // بيع بالقطعة — التكلفة المدخلة وقت البيع، الربح ضمن نوع الصنف
        cost = n.costPrice;
        profit = round2(n.lineTotal - cost);
      } else if (n.isBullion || n.itemType) {
        cost = round2(refined * avg);
        profit = round2(n.lineTotal - cost);
      } else {
        // عمل ورشة: الربح مؤجل للمحجوز حتى الإتمام
        profit =
          status === 'RESERVED'
            ? 0
            : round2(Math.max(0, n.lineTotal - (n.workshopShare ?? 0)));
      }

      const item = await tx.saleItem.create({
        data: {
          saleId: created.id,
          branchId,
          categoryId: n.categoryId,
          itemName: n.itemName,
          itemType: n.itemType,
          quantity: n.quantity,
          carat: n.carat != null ? new Prisma.Decimal(n.carat) : null,
          originalGrams: n.originalGrams != null ? new Prisma.Decimal(n.originalGrams) : null,
          weightGrams: n.refinedGrams != null ? new Prisma.Decimal(n.refinedGrams) : null,
          costPerGram: new Prisma.Decimal(costPerGram),
          cost: new Prisma.Decimal(cost),
          profit: new Prisma.Decimal(profit),
          workshopShare: n.workshopShare != null ? new Prisma.Decimal(n.workshopShare) : null,
          unitPrice: new Prisma.Decimal(n.unitPrice),
          total: new Prisma.Decimal(n.lineTotal),
        },
      });

      if (n.isBullion && n.bullion && n.refinedGrams != null) {
        await tx.bullionLine.create({
          data: {
            saleItemId: item.id,
            bullionTypeId: n.bullion.bullionTypeId,
            weightPerBullion: new Prisma.Decimal(n.bullion.weightPerBullion),
            count: n.quantity,
            originalGrams: new Prisma.Decimal(n.bullion.originalGrams),
            refinedGrams: new Prisma.Decimal(n.bullion.refinedGrams),
          },
        });
        const dec = await tx.branchBullion.updateMany({
          where: {
            branchId,
            bullionTypeId: n.bullion.bullionTypeId,
            weightPerBullion: new Prisma.Decimal(n.bullion.weightPerBullion),
            count: { gte: n.quantity },
          },
          data: { count: { decrement: n.quantity } },
        });
        if (dec.count !== 1) {
          throw new AppError(400, `عدد سبائك غير كافٍ بالمخزون`);
        }
        bullionTouched = true;
      }

      // الفضة الموزونة (غير السبائك) تُخصم من رصيد silver_stocks؛ السبائك تُدار حصرًا عبر branch_bullions
      if (n.itemType && n.itemType !== SilverType.BULLION && n.refinedGrams != null && n.refinedGrams > 0) {
        affectedSilver.add(n.itemType);
        await moveSilver(tx, {
          branchId,
          type: n.itemType,
          deltaGrams: -n.refinedGrams,
          ...(n.carat != null ? { carat: n.carat } : {}),
          reason: 'SALE',
          docType: 'SALE',
          docId: created.id,
          userId: req.user!.id,
          note: `بيع #${created.id} — ${n.itemName}`,
        });
      }
    }

    // دفتر الدفعات الموحّد
    await tx.payment.createMany({
      data: body.payments.filter((p) => Number(p.amount) > 0).map((p) => ({
        branchId,
        docType: 'SALE' as const,
        saleId: created.id,
        method: p.paymentMethod,
        amount: new Prisma.Decimal(round2(Number(p.amount))),
      })),
    });

    return tx.sale.findUniqueOrThrow({ where: { id: created.id }, include: SALE_INCLUDE });
  });

  emitToBranch(branchId, 'sale:created', { sale: serializeSale(sale) });
  await broadcastSilverStocks(branchId, affectedSilver);
  if (bullionTouched) emitToBranch(branchId, 'bullion:updated', {});
  res.status(201).json({ sale: serializeSale(sale) });
}

// ═══════════════════════════ القوائم والتفاصيل ═══════════════════════════

export async function listSales(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const status = req.query.status as SaleStatus | undefined;
  const reservedOnly = Boolean(req.query.reservedOnly);
  const hasReturns = Boolean(req.query.hasReturns);

  const saleDate: Prisma.DateTimeFilter = {};
  if (from) saleDate.gte = new Date(from);
  if (to) saleDate.lte = new Date(to);

  const where: Prisma.SaleWhereInput = {
    branchId,
    ...(Object.keys(saleDate).length ? { saleDate } : {}),
    ...(reservedOnly
      ? { status: SaleStatus.RESERVED }
      : hasReturns
        ? { OR: [{ status: SaleStatus.RETURNED }, { status: SaleStatus.COMPLETED, saleReturns: { some: {} } }] }
        : status
          ? { status }
          : {}),
  };

  const [total, sales] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      orderBy: { saleDate: 'desc' },
      skip,
      take: limit,
      include: SALE_INCLUDE,
    }),
  ]);

  res.json({
    items: sales.map(serializeSale),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

export async function getSale(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const saleId = Number(req.params.saleId);

  const sale = await prisma.sale.findUnique({ where: { id: saleId }, include: SALE_INCLUDE });
  if (!sale || sale.branchId !== branchId) throw new AppError(404, 'البيعة غير موجودة');

  res.json({ sale: serializeSale(sale) });
}

// ═══════════════════════════ تعديل بيعة ═══════════════════════════

interface EditInputItem {
  id?: number;
  categoryId?: number | null;
  itemType?: SilverType | null;
  carat?: number | null;
  originalGrams?: number | null;
  weightGrams?: number;
  pricePerGram?: number;
  price?: number;
  costPrice?: number | null;
  quantity?: number;
  /** بيانات السبيكة — عند إرسالها يُعالج السطر كسبيكة (وإن كان سابقًا غير سبيكة يُحوَّل) */
  bullion?: { bullionTypeId: number; weightPerBullion: number } | null;
  workshopShare?: number | null;
}

export async function updateSale(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const saleId = Number(req.params.saleId);
  const body = req.body as {
    note?: string | null;
    paidAmount?: number | null;
    customerName?: string | null;
    customerPhone?: string | null;
    reservationNote?: string | null;
    editReason?: string | null;
    paymentMethods?: PaymentMethod[];
    items?: EditInputItem[];
  };

  const changedSilver = new Set<string>();
  let changedBullion = false;

  const result = await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({
      where: { id: saleId },
      include: { payments: true, saleItems: { include: { bullionLine: true } } },
    });
    if (!sale || sale.branchId !== branchId) throw new AppError(404, 'البيعة غير موجودة');
    if (sale.status === 'RETURNED') throw new AppError(400, 'لا يمكن تعديل بيعة مرتجعة');
    const isReserved = sale.status === 'RESERVED';

    const existing = new Map<any, any>(sale.saleItems.map((it) => [it.id, it]));
    const requested = body.items ?? [];

    let total = 0;

    // ── تحديث / إنشاء الأصناف وتعديل رصيد الفضة بالفرق ──
    for (const r of requested) {
      const isExistingRow = r.id != null && existing.has(r.id);
      const oldRow = isExistingRow ? existing.get(r.id as number)! : null;

      // ── سبيكة: تُدار حصرًا عبر مخزون السبائك (branch_bullions) لا عبر رصيد الفضة ──
      if (r.bullion != null || r.itemType === SilverType.BULLION) {
        if (!r.bullion) throw new AppError(400, 'بيانات السبيكة مطلوبة');
        const bullionTypeId = Number(r.bullion.bullionTypeId);
        if (!Number.isInteger(bullionTypeId) || bullionTypeId <= 0) throw new AppError(400, 'نوع السبيكة غير صالح');
        const w = round3(Number(r.bullion.weightPerBullion));
        if (w <= 0) throw new AppError(400, 'وزن السبيكة غير صالح');
        const qty = Math.trunc(Number(r.quantity ?? 1));
        if (!Number.isInteger(qty) || qty <= 0) throw new AppError(400, 'عدد السبائك غير صالح');

        const bt = await tx.bullionType.findUnique({ where: { id: bullionTypeId } });
        if (!bt) throw new AppError(400, 'نوع السبيكة غير موجود');
        const itemName = `سبائك ${bt.name} (${w}جم)`;
        const original = round3(w * qty);
        const refined = refineBullion(original);
        const ppg = r.pricePerGram != null ? round2(Number(r.pricePerGram)) : 0;
        // السعر الإجمالي المُدخل يدويًا هو المرجع، وإلا = سعر الجرام × الوزن الخام
        const lineTotal = r.price != null ? round2(Number(r.price)) : round2(ppg * original);
        total = round2(total + lineTotal);
        const avg = await getAvgCostByType(tx, branchId, SilverType.BULLION);
        const cost = round2(refined * avg);
        const profit = round2(lineTotal - cost);

        // استعادة الرصيد القديم قبل الخصم الجديد (بقاءً سبيكة أو تحويلًا إليها)
        if (isExistingRow && oldRow!.bullionLine) {
          const bl = oldRow!.bullionLine;
          const stock = await tx.branchBullion.findFirst({
            where: { branchId, bullionTypeId: bl.bullionTypeId, weightPerBullion: bl.weightPerBullion },
          });
          if (stock) await tx.branchBullion.update({ where: { id: stock.id }, data: { count: { increment: bl.count } } });
        } else if (isExistingRow && oldRow!.itemType && oldRow!.itemType !== SilverType.BULLION && oldRow!.weightGrams) {
          // تحويل من فضة إلى سبيكة: إعادة الوزن المحيَّف القديم للفضة
          changedSilver.add(oldRow!.itemType);
          await moveSilver(tx, {
            branchId,
            type: oldRow!.itemType,
            deltaGrams: oldRow!.weightGrams.toNumber(),
            reason: 'SALE_RETURN',
            docType: 'SALE',
            docId: saleId,
            userId: req.user!.id,
            note: `تحويل صنف إلى سبيكة ببيع #${saleId} — ${oldRow!.itemName}`,
          });
        }

        // خصم العدد الجديد ذرّيًا مع فحص الكفاية
        const dec = await tx.branchBullion.updateMany({
          where: { branchId, bullionTypeId, weightPerBullion: new Prisma.Decimal(w), count: { gte: qty } },
          data: { count: { decrement: qty } },
        });
        if (dec.count !== 1) throw new AppError(400, 'لا يوجد عدد كافٍ من السبائك في مخزون الفرع');

        const bullionData = {
          bullionTypeId,
          weightPerBullion: new Prisma.Decimal(w),
          count: qty,
          originalGrams: new Prisma.Decimal(original),
          refinedGrams: new Prisma.Decimal(refined),
        };
        if (isExistingRow) {
          await tx.saleItem.update({
            where: { id: r.id as number },
            data: {
              categoryId: r.categoryId ?? oldRow!.categoryId,
              itemName,
              itemType: SilverType.BULLION,
              quantity: qty,
              carat: new Prisma.Decimal(999),
              originalGrams: new Prisma.Decimal(original),
              weightGrams: new Prisma.Decimal(refined),
              unitPrice: new Prisma.Decimal(ppg),
              total: new Prisma.Decimal(lineTotal),
              cost: new Prisma.Decimal(cost),
              profit: new Prisma.Decimal(isReserved ? 0 : profit),
              workshopShare: null,
            },
          });
          await tx.bullionLine.deleteMany({ where: { saleItemId: r.id as number } });
          await tx.bullionLine.create({ data: { saleItemId: r.id as number, ...bullionData } });
          existing.delete(r.id as number);
        } else {
          const created = await tx.saleItem.create({
            data: {
              saleId,
              branchId,
              categoryId: r.categoryId ?? null,
              itemName,
              itemType: SilverType.BULLION,
              quantity: qty,
              carat: new Prisma.Decimal(999),
              originalGrams: new Prisma.Decimal(original),
              weightGrams: new Prisma.Decimal(refined),
              unitPrice: new Prisma.Decimal(ppg),
              total: new Prisma.Decimal(lineTotal),
              cost: new Prisma.Decimal(cost),
              profit: new Prisma.Decimal(isReserved ? 0 : profit),
              workshopShare: null,
            },
          });
          await tx.bullionLine.create({ data: { saleItemId: created.id, ...bullionData } });
        }
        changedBullion = true;
        continue;
      }

      // النوع: معزول عن السبائك — لا يُمرَّر BULLION إلى رصيد الفضة أبدًا
      const itemType = r.itemType != null
        ? r.itemType
        : isExistingRow
          ? (oldRow!.itemType === SilverType.BULLION ? null : oldRow!.itemType ?? null)
          : null;
      const carat = r.carat != null ? Number(r.carat) : null;
      // الوزن الخام: الواجهة ترسل originalGrams (قبل التحييف) — إن لم يُرسل نستخدم weightGrams كخام
      const raw = round3(Number(r.originalGrams ?? r.weightGrams ?? 0));
      const refined = itemType && raw > 0
        ? (carat != null ? refineWeight(raw, carat) : round3(raw))
        : 0;
      const unitPrice = round2(Number(r.pricePerGram ?? r.price ?? 0));
      // السعر الإجمالي المُدخل يدويًا هو المرجع، وإلا يُحسب من الوزن × سعر الجرام
      const lineTotal = itemType && raw > 0
        ? (r.price != null ? round2(Number(r.price)) : round2(unitPrice * raw))
        : round2(Number(r.price ?? 0));
      total = round2(total + lineTotal);

      const avg = itemType ? await getAvgCostByType(tx, branchId, itemType) : 0;
      // البيع بالقطعة (itemType + وزن صفر): التكلفة تُحفظ كتكلفة وقت البيع (costPrice)
      const isPiece = itemType && raw <= 0;
      const cost = isPiece
        ? round2(Number(r.costPrice ?? (isExistingRow ? (oldRow!.cost?.toNumber() ?? 0) : 0)))
        : itemType
          ? round2((refined || 0) * avg)
          : 0;
      const profit = itemType ? round2(lineTotal - cost) : round2(Math.max(0, lineTotal - (r.workshopShare ?? 0)));

      if (isExistingRow) {
        const old = oldRow!;
        let oldRefined = old.weightGrams?.toNumber() ?? 0;
        // تحويل من سبيكة إلى نوع آخر: استعادة العدد للمخزون وحذف سطر السبيكة بلا أي حركة فضة
        if (old.bullionLine) {
          changedBullion = true;
          const bl = old.bullionLine;
          const stock = await tx.branchBullion.findFirst({
            where: { branchId, bullionTypeId: bl.bullionTypeId, weightPerBullion: bl.weightPerBullion },
          });
          if (stock) await tx.branchBullion.update({ where: { id: stock.id }, data: { count: { increment: bl.count } } });
          await tx.bullionLine.deleteMany({ where: { saleItemId: old.id } });
          oldRefined = 0;
        }
        const isWeighted = itemType != null;
        const newRefined = isWeighted ? refined : 0;
        await tx.saleItem.update({
          where: { id: r.id as number },
          data: {
            categoryId: r.categoryId ?? old.categoryId,
            itemName: old.itemName,
            itemType,
            carat: carat != null ? new Prisma.Decimal(carat) : null,
            originalGrams: isWeighted && raw > 0 ? new Prisma.Decimal(raw) : null,
            weightGrams: newRefined > 0 ? new Prisma.Decimal(newRefined) : null,
            unitPrice: new Prisma.Decimal(isWeighted ? round2(unitPrice) : round2(Number(r.price ?? 0))),
            total: new Prisma.Decimal(lineTotal),
            cost: new Prisma.Decimal(cost),
            profit: new Prisma.Decimal(isReserved ? 0 : profit),
            workshopShare: r.workshopShare != null ? new Prisma.Decimal(r.workshopShare) : null,
          },
        });
        // تعديل رصيد الفضة بالفرق (تصحيح الإشارة): زيادة المحيَّف ⇐ خصم من المخزون، نقصانه ⇐ إضافة إليه
        const delta = round4(oldRefined - newRefined);
        if (itemType && delta !== 0) {
          changedSilver.add(itemType);
          await moveSilver(tx, {
            branchId,
            type: itemType,
            deltaGrams: delta,
            ...(carat != null ? { carat } : {}),
            reason: 'SALE',
            docType: 'SALE',
            docId: saleId,
            userId: req.user!.id,
            note: `تعديل بيع #${saleId} — ${old.itemName}`,
          });
        }
        existing.delete(r.id as number);
      } else if (r.categoryId) {
        const cat = await tx.category.findUnique({ where: { id: r.categoryId }, include: { type: true } });
        if (!cat) throw new AppError(400, 'الصنف غير موجود');
        const effectiveType = itemType != null
          ? itemType
          : cat.type?.slug === 'workshop'
            ? null
            : cat.type?.slug === 'women'
              ? SilverType.WOMEN
              : SilverType.MEN;
        const newItem = await tx.saleItem.create({
          data: {
            saleId,
            branchId,
            categoryId: r.categoryId,
            itemName: cat.name,
            itemType: effectiveType,
            quantity: 1,
            carat: carat != null ? new Prisma.Decimal(carat) : null,
            originalGrams: effectiveType && raw > 0 ? new Prisma.Decimal(raw) : null,
            weightGrams: refined > 0 ? new Prisma.Decimal(refined) : null,
            unitPrice: new Prisma.Decimal(unitPrice),
            total: new Prisma.Decimal(lineTotal),
            cost: new Prisma.Decimal(cost),
            profit: new Prisma.Decimal(isReserved ? 0 : profit),
            workshopShare: r.workshopShare != null ? new Prisma.Decimal(r.workshopShare) : null,
          },
        });
        if (effectiveType && effectiveType !== SilverType.BULLION && refined > 0) {
          changedSilver.add(effectiveType);
          await moveSilver(tx, {
            branchId,
            type: effectiveType,
            deltaGrams: -refined,
            ...(carat != null ? { carat } : {}),
            reason: 'SALE',
            docType: 'SALE',
            docId: saleId,
            userId: req.user!.id,
            note: `إضافة صنف ببيع #${saleId} — ${cat.name}`,
          });
        }
        void newItem;
      }
    }

    // ── الأصناف المحذوفة من النسخة المعدَّلة: استعادة رصيد الفضة وحذفها ──
    for (const [, old] of existing) {
      if (old.bullionLine) {
        changedBullion = true;
        const bl = old.bullionLine;
        const stock = await tx.branchBullion.findFirst({
          where: { branchId, bullionTypeId: bl.bullionTypeId, weightPerBullion: bl.weightPerBullion },
        });
        if (stock) {
          await tx.branchBullion.update({ where: { id: stock.id }, data: { count: { increment: bl.count } } });
        }
        await tx.bullionLine.deleteMany({ where: { saleItemId: old.id } });
        // رصيد السبائك يُدار حصرًا عبر branch_bullions — لا حركة على silver_stocks لـ BULLION
      } else if (old.itemType && old.weightGrams) {
        changedSilver.add(old.itemType);
        await moveSilver(tx, {
          branchId,
          type: old.itemType,
          deltaGrams: old.weightGrams.toNumber(),
          ...(old.carat != null ? { carat: old.carat.toNumber() } : {}),
          reason: 'SALE_RETURN',
          docType: 'SALE',
          docId: saleId,
          userId: req.user!.id,
          note: `حذف صنف من بيع #${saleId} — ${old.itemName}`,
        });
      }
      await tx.saleItem.delete({ where: { id: old.id } });
    }

    // ── إجمالي + الدفعات ──
    total = round2(total);
    await tx.sale.update({
      where: { id: saleId },
      data: {
        totalAmount: new Prisma.Decimal(total),
        note: body.note ?? null,
        customerName: body.customerName ?? null,
        customerPhone: body.customerPhone ?? null,
        reservationNote: isReserved ? body.reservationNote ?? null : null,
        editReason: body.editReason ?? sale.editReason ?? null,
        editedAt: new Date(),
        editedBy: req.user!.id,
        ...(isReserved && body.paidAmount != null
          ? { depositAmount: new Prisma.Decimal(round2(body.paidAmount)) }
          : {}),
      },
    });

    if (isReserved) {
      // حجز: توزيع العربون الحالي على طرق الدفع المختارة (إن وُجد)
      const paid = round2(body.paidAmount ?? 0);
      const oldPaymentIds = sale.payments.map((p) => p.id);
      if (oldPaymentIds.length) await tx.payment.deleteMany({ where: { id: { in: oldPaymentIds } } });
      const parts = splitPayments(body.paymentMethods ?? ['CASH'], paid);
      if (parts.length) {
        await tx.payment.createMany({
          data: parts.map((p) => ({
            branchId,
            docType: 'SALE' as const,
            saleId,
            method: p.paymentMethod,
            amount: new Prisma.Decimal(p.amount),
          })),
        });
      }
    } else {
      // تامة: توزيع إجمالي البيعة على طرق الدفع المختارة
      const oldPaymentIds = sale.payments.map((p) => p.id);
      if (oldPaymentIds.length) await tx.payment.deleteMany({ where: { id: { in: oldPaymentIds } } });
      const parts = splitPayments(body.paymentMethods ?? ['CASH'], total);
      await tx.payment.createMany({
        data: parts.map((p) => ({
          branchId,
          docType: 'SALE' as const,
          saleId,
          method: p.paymentMethod,
          amount: new Prisma.Decimal(p.amount),
        })),
      });
    }

    return tx.sale.findUniqueOrThrow({ where: { id: saleId }, include: SALE_INCLUDE });
  });

  const serialized = serializeSale(result);
  emitToBranch(branchId, 'sale:updated', { sale: serialized });
  await broadcastSilverStocks(branchId, changedSilver);
  if (changedBullion) emitToBranch(branchId, 'bullion:updated', {});
  res.json({ sale: serialized });
}

// ═══════════════════════════ إتمام الحجز ═══════════════════════════

export async function completeReservation(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const saleId = Number(req.params.saleId);
  const { paymentMethod = 'CASH', note } = req.body as {
    paymentMethod?: PaymentMethod;
    note?: string;
  };

  const { result, remaining } = await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({
      where: { id: saleId },
      include: { payments: true, saleItems: true },
    });
    if (!sale || sale.branchId !== branchId) throw new AppError(404, 'البيعة غير موجودة');
    if (sale.status !== 'RESERVED') throw new AppError(400, 'هذه البيعة ليست محجوزة');

    const paid = sale.payments.reduce((a, p) => a + p.amount.toNumber(), 0);
    const remaining = round2(sale.totalAmount.toNumber() - paid);
    if (remaining <= 0) throw new AppError(400, 'لا يوجد مبلغ متبقي على هذا الحجز');

    // تسديد الباقي كدفعة نهائية في الدفتر الموحّد
    await tx.payment.create({
      data: {
        branchId,
        docType: 'SALE',
        saleId,
        method: paymentMethod,
        amount: new Prisma.Decimal(remaining),
      },
    });

    // تحقيق أرباح الورشة المؤجلة
    for (const it of sale.saleItems) {
      if (it.workshopShare == null || it.returned) continue;
      const realized = Math.max(
        0,
        round2(it.unitPrice.toNumber() * it.quantity - it.workshopShare.toNumber()),
      );
      await tx.saleItem.update({ where: { id: it.id }, data: { profit: new Prisma.Decimal(realized) } });
    }

    return {
      result: await tx.sale.update({
        where: { id: saleId },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          completedBy: req.user!.id,
          ...(note !== undefined ? { note } : {}),
        },
        include: SALE_INCLUDE,
      }),
      remaining,
    };
  });

  const serialized = serializeSale(result);
  emitToBranch(branchId, 'sale:completed', { sale: serialized });
  emitToBranch(branchId, 'sale:updated', { sale: serialized });

  res.json({ sale: serialized, balance: remaining });
}

// ═══════════════════════════ المرتجعات ═══════════════════════════

async function restoreItemStock(
  tx: Prisma.TransactionClient,
  branchId: number,
  userId: number,
  saleId: number,
  item: ItemLike & { bullionLine: BullionLineLike | null },
): Promise<void> {
  // سبيكة → استعادة العدد بمخزون السبائك (بدون حركة على silver_stocks — يُدار عبر branch_bullions)
  if (item.bullionLine) {
    const bl = item.bullionLine;
    const existing = await tx.branchBullion.findFirst({
      where: {
        branchId,
        bullionTypeId: bl.bullionTypeId,
        weightPerBullion: bl.weightPerBullion,
      },
    });
    if (existing) {
      await tx.branchBullion.update({
        where: { id: existing.id },
        data: { count: { increment: bl.count } },
      });
    } else {
      await tx.branchBullion.create({
        data: {
          branchId,
          bullionTypeId: bl.bullionTypeId,
          weightPerBullion: bl.weightPerBullion,
          count: bl.count,
        },
      });
    }
    return;
  }

  if (item.itemType && item.weightGrams) {
    await moveSilver(tx, {
      branchId,
      type: item.itemType,
      deltaGrams: item.weightGrams.toNumber(),
      ...(item.carat != null ? { carat: item.carat.toNumber() } : {}),
      reason: 'SALE_RETURN',
      docType: 'SALE',
      docId: saleId,
      userId,
      note: `مرتجع بيع #${saleId} — ${item.itemName}`,
    });
  }
}

// إرجاع نهائي كامل
export async function returnSale(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const saleId = Number(req.params.saleId);
  const { reason = '' } = req.body as { reason: string | null };
  const returnReason = reason && reason.trim() ? reason.trim() : 'بدون سبب';

  const returnedSilver = new Set<string>();
  let returnedBullion = false;

  await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({
      where: { id: saleId },
      include: { saleItems: { include: { bullionLine: { include: { bullionType: true } } } }, saleReturns: true },
    });
    if (!sale || sale.branchId !== branchId) throw new AppError(404, 'البيعة غير موجودة');
    if (sale.status === 'RETURNED') throw new AppError(400, 'هذه البيعة مرتجعة بالفعل');
    if (sale.saleReturns.length > 0) throw new AppError(400, 'هذه البيعة مرتجعة بالفعل');

    for (const it of sale.saleItems) {
      if (!it.returned) {
        await restoreItemStock(tx, branchId, req.user!.id, saleId, it as never);
        if (it.bullionLine) returnedBullion = true;
        else if (it.itemType && it.weightGrams) returnedSilver.add(it.itemType);
      }
    }

    await tx.saleItem.updateMany({ where: { saleId }, data: { returned: true } });
    await tx.saleReturn.create({ data: { saleId, reason: returnReason, amount: sale.totalAmount } });
    await tx.sale.update({ where: { id: saleId }, data: { status: 'RETURNED' } });
  });

  const updated = await prisma.sale.findUnique({ where: { id: saleId }, include: SALE_INCLUDE });
  const serialized = serializeSale(updated!);
  emitToBranch(branchId, 'sale:returned', { sale: serialized });
  await broadcastSilverStocks(branchId, returnedSilver);
  if (returnedBullion) emitToBranch(branchId, 'bullion:updated', {});

  res.json({ sale: serialized });
}

// إرجاع صنف واحد داخل الفاتورة
export async function returnSaleItem(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const saleId = Number(req.params.saleId);
  const itemId = Number(req.params.itemId);
  const { reason = '' } = req.body as { reason: string | null };
  const returnReason = reason && reason.trim() ? reason.trim() : 'بدون سبب';

  let itemSilver: SilverType | null = null;
  let itemBullion = false;

  const becameFullyReturned = await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({ where: { id: saleId }, select: { branchId: true, status: true } });
    if (!sale || sale.branchId !== branchId) throw new AppError(404, 'البيعة غير موجودة');
    if (sale.status === 'RETURNED') throw new AppError(400, 'هذه البيعة مرتجعة بالفعل');
    if (sale.status === 'RESERVED') {
      throw new AppError(400, 'لا يمكن الإرجاع الجزئي لبيعة محجوزة — أكملها أو أرجعها كاملة');
    }

    const item = await tx.saleItem.findUnique({
      where: { id: itemId },
      include: { bullionLine: { include: { bullionType: true } } },
    });
    if (!item || item.saleId !== saleId) throw new AppError(404, 'الصنف غير موجود في هذه البيعة');
    if (item.returned) throw new AppError(400, 'هذا الصنف مرتجع بالفعل');

    await restoreItemStock(tx, branchId, req.user!.id, saleId, item as never);
    itemSilver = item.bullionLine ? null : item.itemType && item.weightGrams ? item.itemType : null;
    itemBullion = Boolean(item.bullionLine);
    await tx.saleItem.update({ where: { id: itemId }, data: { returned: true } });

    const newTotal = round2(Math.max(0, (await tx.sale.findUniqueOrThrow({ where: { id: saleId }, select: { totalAmount: true } })).totalAmount.toNumber() - item.total.toNumber()));
    await tx.sale.update({
      where: { id: saleId },
      data: { totalAmount: new Prisma.Decimal(newTotal) },
    });

    await tx.saleReturn.create({ data: { saleId, reason: returnReason, amount: item.total } });
    const remainingCount = await tx.saleItem.count({ where: { saleId, returned: false } });
    if (remainingCount === 0) {
      await tx.sale.update({ where: { id: saleId }, data: { status: 'RETURNED' } });
      return true;
    }
    return false;
  });

  const updated = await prisma.sale.findUnique({ where: { id: saleId }, include: SALE_INCLUDE });
  const serialized = serializeSale(updated!);
  emitToBranch(branchId, 'sale:returned', { sale: serialized });

  if (itemSilver) await broadcastSilverStocks(branchId, new Set([itemSilver]));
  if (itemBullion) emitToBranch(branchId, 'bullion:updated', {});
  res.json({ sale: serialized, fullyReturned: becameFullyReturned });
}