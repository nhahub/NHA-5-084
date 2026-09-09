import { Prisma, MovementReason, DocType, SilverType } from './prisma.js';
import { AppError } from '../lib/errors.js';

type Tx = Prisma.TransactionClient;

export function round2(n: number): number {
  return Math.round((n + Math.abs(n) * 1e-12) * 100) / 100;
}

export function round3(n: number): number {
  return Math.round((n + Math.abs(n) * 1e-12) * 1000) / 1000;
}

export function round4(n: number): number {
  return Math.round((n + Math.abs(n) * 1e-12) * 10000) / 10000;
}

// تحييف: الوزن المحيَّف = (الخام ÷ 925) × العيار — عيار 925 يبقى كما هو
export function refineWeight(rawWeightGrams: number, carat: number): number {
  if (Math.abs(carat - 925) < 1e-9) return round3(rawWeightGrams);
  return round3((rawWeightGrams / 925) * carat);
}

// تحييف السبائك: عيار 999 على أساس 925
export function refineBullion(originalGrams: number): number {
  return round3((originalGrams * 999) / 925);
}

export interface MoveSilverArgs {
  branchId: number;
  type: SilverType;
  /** موقعة: (+) إضافة للمخزون، (−) خصم محكم مع فحص الكفاية */
  deltaGrams: number;
  reason: MovementReason;
  docType?: DocType;
  docId?: number;
  userId?: number | null;
  note?: string | null;
  pricePerGram?: number | null;
}

/**
 * البوابة الوحيدة لأي تغيير في أرصدة الفضة.
 * قاعدة معمارية: لا يجوز لأي كود آخر تعديل silver_stocks.current_grams مباشرة.
 * - الخصم محكم ذريًا: شرط WHERE يفرض ثبات الرصيد ضد البيع المتزامن الزائد.
 * - كل حركة تُكتب في SilverMovement (تدقيق كامل) داخل نفس المعاملة.
 */
export async function moveSilver(
  tx: Tx,
  { branchId, type, deltaGrams, reason, docType, docId, userId, note, pricePerGram }: MoveSilverArgs,
): Promise<void> {
  const delta = round4(deltaGrams);
  if (delta === 0) return;

  // قاعدة معمارية مركزية: السبائك تُدار في مخزون السبائك (branch_bullions) فقط —
  // أي محاولة لتمرير BULLION عبر أرصدة الفضة (silver_stocks) رفض صريح.
  if (type === SilverType.BULLION) {
    throw new AppError(400, 'لا يمكن تمرير السبائك عبر رصيد الفضة — سبائك تُدار في مخزون السبائك فقط');
  }

  if (delta < 0) {
    const out = Math.abs(delta);
    // guarded atomic decrement — يفشل إن لم يكفِ الرصيد لحظة التنفيذ
    const guarded = await tx.silverStock.updateMany({
      where: { branchId, type, currentGrams: { gte: out } },
      data: { currentGrams: { decrement: out } },
    });
    if (guarded.count !== 1) {
      const stock = await tx.silverStock.findUnique({
        where: { branchId_type: { branchId, type } },
      });
      throw new AppError(
        400,
        `رصيد الفضة غير كافٍ (${type}) — المتوفر ${stock?.currentGrams.toNumber() ?? 0} جم والمطلوب ${out} جم`,
      );
    }
  } else {
    const res = await tx.silverStock.updateMany({
      where: { branchId, type },
      data: { currentGrams: { increment: delta } },
    });
    // صف مخزون مفقود (فرع جديد مثلًا) → أنشئه بالقيمة المضافة
    if (res.count !== 1) {
      await tx.silverStock.create({
        data: { branchId, type, currentGrams: delta },
      });
    }
  }

  await tx.silverMovement.create({
    data: {
      branchId,
      type,
      deltaGrams: new Prisma.Decimal(delta),
      reason,
      ...(docType ? { docType } : {}),
      ...(docId != null ? { docId } : {}),
      ...(userId != null ? { userId } : {}),
      ...(note ? { note } : {}),
      ...(pricePerGram != null ? { pricePerGram: new Prisma.Decimal(pricePerGram) } : {}),
    },
  });
}

/**
 * متوسط سعر شراء الجرام للفرع حسب النوع:
 * - MEN / WOMEN ← أسطر فواتير الموردين (price ÷ weight)
 * - SCRAP       ← مشتريات الكسر (price ÷ refinedWeight)
 * - BULLION     ← سجلات شراء السبائك (price ÷ الوزن المحيَّف) فقط — بلا أي ربط بمتوسط الكسر
 */
export async function getAvgCostByType(tx: Tx, branchId: number, type: SilverType): Promise<number> {
  let effective = type;

  // السبائك: متوسط سعر شراء السبائك المُسجَّل (الوزن المرجّح) — يعتمد فقط على ما يسجله الأدمن
  // (شراء إضافة بسعر الجرام) ولا يتأثر أبدًا بمتوسط الكسر؛ بدون سجلات → 0
  if (type === SilverType.BULLION) {
    const purchases = await tx.bullionPurchase.findMany({
      where: { branchId },
      select: { originalGrams: true, costPerGram: true },
    });
    let priceSum = 0;
    let refinedSum = 0;
    for (const p of purchases) {
      const original = p.originalGrams.toNumber();
      priceSum += original * p.costPerGram.toNumber();
      refinedSum += refineBullion(original);
    }
    if (refinedSum > 0) return priceSum / refinedSum;
    return 0;
  }

  if (effective === SilverType.SCRAP) {
    const agg = await tx.scrapPurchaseItem.aggregate({
      where: { purchase: { branchId } },
      _sum: { price: true, refinedWeightGrams: true },
    });
    const sumPrice = agg._sum.price?.toNumber() ?? 0;
    const sumWeight = agg._sum.refinedWeightGrams?.toNumber() ?? 0;
    const { manualWeight, manualValue } = await manualPricedMovements(tx, branchId, effective);
    const totalWeight = sumWeight + manualWeight;
    return totalWeight > 0 ? (sumPrice + manualValue) / totalWeight : 0;
  }

  const agg = await tx.supplierInvoiceItem.aggregate({
    where: {
      invoice: { branchId },
      silverType: effective === SilverType.MEN ? SilverType.MEN : SilverType.WOMEN,
    },
    _sum: { price: true, weightGrams: true },
  });
  const sumPrice = agg._sum.price?.toNumber() ?? 0;
  const sumWeight = agg._sum.weightGrams?.toNumber() ?? 0;

  // التحويلات الواردة (CONVERSION_IN) — يُحتسب وزنها × سعر جرام التحويل في المتوسط
  const convs = await tx.silverConversion.findMany({
    where: {
      branchId,
      toType: effective === SilverType.MEN ? SilverType.MEN : SilverType.WOMEN,
      pricePerGramTarget: { gt: 0 },
    },
    select: { gramsIn: true, pricePerGramTarget: true },
  });
  let convWeight = 0;
  let convValue = 0;
  for (const c of convs) {
    const w = c.gramsIn.toNumber();
    convWeight += w;
    convValue += w * c.pricePerGramTarget.toNumber();
  }

  // إضافات رصيد يدوية بسعر الغرام (MANUAL) — تُحتسب وزنها × سعر الجرام في المتوسط
  const { manualWeight, manualValue } = await manualPricedMovements(tx, branchId, effective);

  const totalWeight = sumWeight + convWeight + manualWeight;
  return totalWeight > 0 ? (sumPrice + convValue + manualValue) / totalWeight : 0;
}

/**
 * حركات الإضافة اليدوية للرصيد (MANUAL) المسجَّلة بسعر جرام — تُدخل في متوسط التكلفة
 * بنفس منطق متوسط الفرع (computeAvgPriceByBranch): الوزن × السعر يُجمَّع مع باقي مصادر الشراء.
 */
async function manualPricedMovements(tx: Tx, branchId: number, type: SilverType): Promise<{ manualWeight: number; manualValue: number }> {
  const rows = await tx.silverMovement.findMany({
    where: {
      branchId,
      type,
      reason: 'MANUAL',
      deltaGrams: { gt: 0 },
      pricePerGram: { not: null },
    },
    select: { deltaGrams: true, pricePerGram: true },
  });
  let manualWeight = 0;
  let manualValue = 0;
  for (const m of rows) {
    const w = m.deltaGrams.toNumber();
    manualWeight += w;
    manualValue += w * (m.pricePerGram?.toNumber() ?? 0);
  }
  return { manualWeight, manualValue };
}

