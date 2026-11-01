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

// ════════════════════════ متوسط تكلفة الكسر (SCRAP) ════════════════════════

/**
 * متوسط تكلفة «الكسر» — متوسط مرجّح متحرك محفوظ على صف المخزون (SCRAP فقط):
 * - كل إضافة بسعر جرام تُدمج في المتوسط: (الرصيد × المتوسط + الكمية × السعر) ÷ الرصيد الجديد.
 * - لو الرصيد صفر أو المتوسط صفر → المتوسط الجديد = سعر الإضافة (بداية نظيفة).
 * - الصرف الجزئي لا يغيّر المتوسط إطلاقًا.
 * الحساب والزيادة في جملة UPDATE واحدة (ذرّية) فلا سباق بين عمليتي شراء متزامنتين.
 */
export async function applyScrapAverageOnAdd(
  tx: Tx,
  branchId: number,
  addedGrams: number,
  pricePerGram: number,
): Promise<void> {
  const grams = round4(addedGrams);
  const price = round2(pricePerGram);
  if (grams <= 0 || price <= 0) return;

  // في MySQL تُقيَّم التعيينات من اليسار إلى اليمين: تعبير المتوسط يقرأ current_grams
  // قبل تحديثها في نفس الجملة، فهو الرصيد السابق المطلوب في المعادلة.
  const res: any = await tx.$queryRaw`
    UPDATE silver_stocks
       SET avg_price_per_gram = CASE
             WHEN current_grams <= 0 OR avg_price_per_gram <= 0 THEN ${price}
             ELSE ((current_grams * avg_price_per_gram) + (${grams} * ${price})) / (current_grams + ${grams})
           END,
           current_grams = current_grams + ${grams}
     WHERE branch_id = ${branchId} AND type = 'SCRAP'
  `;
  if (Number(res?.affectedRows ?? 0) === 1) return;

  // صف مخزون مفقود (فرع جديد) → يُنشأ بالكمية والمتوسط معًا
  await tx.silverStock.create({
    data: {
      branchId,
      type: SilverType.SCRAP,
      currentGrams: new Prisma.Decimal(grams),
      avgPricePerGram: new Prisma.Decimal(price),
    },
  });
}

/**
 * عند وصول رصيد الكسر إلى الصفر: المتوسط يعود 0 — الإضافة التالية تبدأ بسعرها الجديد
 * (بلا أثر من تكاليف الرصيد القديم الذي تم صرفه بالكامل).
 */
export async function resetScrapAverageIfEmpty(tx: Tx, branchId: number): Promise<void> {
  await tx.$queryRaw`
    UPDATE silver_stocks
       SET avg_price_per_gram = 0
     WHERE branch_id = ${branchId} AND type = 'SCRAP'
       AND current_grams <= 0 AND avg_price_per_gram <> 0
  `;
}

export interface MoveSilverArgs {
  branchId: number;
  type: SilverType;
  /** موقعة: (+) إضافة للمخزون، (−) خصم محكم مع فحص الكفاية */
  deltaGrams: number;
  reason: MovementReason;
  docType?;
  docId?: number;
  /** عيار العامود الجديد (null/0 → بلا عيار — يبقى الرصيد للنوع فقط) */
  carat?: number | null;
  /** صنف الكتالوج (اختياري؛ عند وروده يُحدّث أرصدة الأصناف في أمان) */
  categoryId?: number | null;
  /** الوزن المُكرَّر بالجرام (المُدخَل بالعيار/الصنف مع خام) — خصم/تحديث اختياري */
  refinedWeightGrams?: number | null;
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
  args: {
    branchId: number;
    type: SilverType;
    /** موقعة: (+) إضافة للمخزون، (−) خصم محكم مع فحص الكفاية */
    deltaGrams: number;
    reason: MovementReason;
    carat?: number | null;
    categoryId?: number | null;
    refinedWeightGrams?: number | null;
    docType?: DocType;
    docId?: number;
    userId?: number | null;
    note?: string | null;
    pricePerGram?: number | null;
  },
): Promise<void> {
  const { branchId, type, deltaGrams, reason, carat, categoryId, refinedWeightGrams, docType, docId, userId, note, pricePerGram } = args;
  const delta = round4(deltaGrams);
  if (delta === 0) return;

  // قاعدة معمارية مركزية: السبائك تُدار في مخزون السبائك (branch_bullions) فقط —
  // أي محاولة لتمرير BULLION عبر أرصدة الفضة (silver_stocks) رفض صريح.
  if (type === SilverType.BULLION) {
    throw new AppError(400, 'لا يمكن تمرير السبائك عبر رصيد الفضة — سبائك تُدار في مخزون السبائك فقط');
  }

  if (delta < 0) {
    const out = Math.abs(delta);
    // خصم الصنف (إن مُحدَّد وحقيقي): categoryId 0 = «بدون صنف» (مرسَل) لا يُخصَّص له رصيد في silver_category_grams
    if (categoryId != null && categoryId > 0) {
      const guardedCat = await tx.silverCategoryGrams.updateMany({
        where: {
          branchId,
          type,
          categoryId,
          currentGrams: { gte: out },
        },
        data: { currentGrams: { decrement: out } },
      });
      if (guardedCat.count !== 1) {
        const bal = await tx.silverCategoryGrams.findUnique({
          where: {
            branchId_type_categoryId: { branchId, type, categoryId },
          },
        });
        throw new AppError(
          400,
          `رصيد صنف «${categoryId}» غير كافٍ للنوع ${type} — المتوفر ${bal?.currentGrams?.toNumber() ?? 0} جم والمطلوب ${out} جم (البيع من صنف يُخصم من رصيد الصنف حصرًا)`,
        );
      }
    }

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

    // الكسر: صرف الرصيد بالكامل يُصفّر متوسط التكلفة المرجح (الصرف الجزئي لا يغيّره)
    if (type === SilverType.SCRAP) {
      await resetScrapAverageIfEmpty(tx, branchId);
    }

    // خصم رصيد العيار: خصم ذرّي محكم من الصندوق (carat, categoryId) — لو لم يكفِ:
    //  - خصم بلا صنف (categoryId=null): يتجاوز صناديق العيار (تبقى كل صنف) عابرًا ليمتص من
    //    كامل رصيد العيار مهما كان تصنيفه قبل الحكم على الكفاية.
    //  - خصم بصنف (categoryId≠null): باقٍ على صندوقه تحديدًا (متوافق مع قيد أرصدة الأصناف).
    //  - SALE / SALE_RETURN / MANUAL (إصلاح إداري) → يُخصم المتاح ثم يُخصم الباقي
    //    من صندوق "بدون عيار" (قد يصبح سالبًا — دلالته: بيع/تعديل بلا عيار مسجّل).
    //  - بقية الأسباب (تحويل/محوّل/تسليم…) → فشل صريح بلا مساس بالرصيد.
    if (carat != null) {
      const catSentinel = categoryId ?? 0;
      const caratKey = { branchId, type, carat, categoryId: catSentinel };
      let remaining = out;

      //(1) الصندوق المحدد (carat, catSentinel) — إن كفى فكل شيء محسوم
      const exact = await tx.silverCaratGrams.updateMany({
        where: { ...caratKey, currentGrams: { gte: remaining } },
        data: { currentGrams: { decrement: remaining } },
      });

      if (exact.count !== 1) {
        //(2) بلا صنف: امتصاص عابر عبر بقية صناديق هذا العيار (من الأكبر للأصغر)
        if (categoryId == null) {
          const buckets = await tx.silverCaratGrams.findMany({
            where: { branchId, type, carat, currentGrams: { gt: 0 } },
            orderBy: { currentGrams: 'desc' },
          });
          for (const b of buckets) {
            if (remaining <= 0) break;
            const g = round3(b.currentGrams.toNumber());
            const part = Math.min(remaining, g);
            const ok = await tx.silverCaratGrams.updateMany({
              where: {
                branchId: b.branchId,
                type: b.type,
                carat: b.carat.toNumber(),
                categoryId: b.categoryId,
                currentGrams: { gte: part },
              },
              data: { currentGrams: { decrement: part } },
            });
            if (ok.count === 1) remaining = round4(remaining - part);
          }
        }

        //(3) الباقي غير المغطى: خصم من متاح الصندوق المحدد (إن وُجد رصيد جزئي)
        if (remaining > 0) {
          const bal = await tx.silverCaratGrams.findUnique({
            where: { branchId_type_carat_categoryId: caratKey },
          });
          const avail = bal?.currentGrams?.toNumber() ?? 0;
          const fallbackReasons = new Set<MovementReason>(['SALE', 'SALE_RETURN', 'MANUAL']);
          const coverable = Math.min(avail > 0 ? avail : 0, remaining);

          if (fallbackReasons.has(reason)) {
            // يُخصم المتاح الفعلي متى وُجد ثم يسقط الباقي في صندوق "بدون عيار"
            if (coverable > 0) {
              await tx.silverCaratGrams.updateMany({
                where: { ...caratKey, currentGrams: { gte: coverable } },
                data: { currentGrams: { decrement: coverable } },
              });
            }
            const sink = round4(remaining - coverable);
            if (sink > 0) {
              await tx.silverCaratGrams.upsert({
                where: { branchId_type_carat_categoryId: { branchId, type, carat: 0, categoryId: catSentinel } },
                update: { currentGrams: { increment: -sink } },
                create: {
                  branchId,
                  type,
                  carat: new Prisma.Decimal(0),
                  categoryId: catSentinel,
                  currentGrams: -sink,
                },
              });
            }
          } else {
            throw new AppError(
              400,
              `رصيد عيار ${carat} (${type}) غير كافٍ — المتوفر ${round4(out - remaining)} جم والمطلوب ${out} جم (لا يتجاوز تحويل/تسليم بغير كفاية العيار)`,
            );
          }
        }
      }
    } else {
      // خصم بلا عيار → يسقط في صندوق "بدون عيار" (قد يظهر بالخلف بعيارات غير مسجلة)
      await tx.silverCaratGrams.upsert({
        where: {
          branchId_type_carat_categoryId: {
            branchId,
            type,
            carat: 0,
            categoryId: categoryId ?? 0,
          },
        },
        update: { currentGrams: { increment: -out } },
        create: {
          branchId,
          type,
          carat: new Prisma.Decimal(0),
          categoryId: categoryId ?? 0,
          currentGrams: -out,
        },
      });
    }
  } else {
    // الكسر المُضاف بسعر جرام: يدخل المتوسط المرجح المتحرك في نفس التحديث الذرّي.
    // أي إضافة بلا سعر (تحويل داخل فرع/توزيع صنف) تزيد الرصيد فقط ولا تمس المتوسط.
    if (type === SilverType.SCRAP && pricePerGram != null && pricePerGram > 0) {
      await applyScrapAverageOnAdd(tx, branchId, delta, pricePerGram);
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

    // زيادة رصيد الصنف (إن مُحدَّد وحقيقي) — categoryId 0 = «بدون صنف» لا يُخصَّص له صف في silver_category_grams
    if (categoryId != null && categoryId > 0) {
      await tx.silverCategoryGrams.upsert({
        where: {
          branchId_type_categoryId: { branchId, type, categoryId },
        },
        update: { currentGrams: { increment: delta } },
        create: { branchId, type, categoryId, currentGrams: delta },
      });
    }

    // زيادة رصيد العيار: صندوق (carat، categoryId) — carat=0 → "بدون عيار"، categoryId=0 → "بدون صنف"
    await tx.silverCaratGrams.upsert({
      where: {
        branchId_type_carat_categoryId: {
          branchId,
          type,
          carat: carat ?? 0,
          categoryId: categoryId ?? 0,
        },
      },
      update: { currentGrams: { increment: delta } },
      create: {
        branchId,
        type,
        carat: new Prisma.Decimal(carat ?? 0),
        categoryId: categoryId ?? 0,
        currentGrams: delta,
      },
    });
  }

  await tx.silverMovement.create({
    data: {
      branchId,
      type,
      deltaGrams: new Prisma.Decimal(delta),
      ...(carat != null ? { carat: new Prisma.Decimal(carat) } : {}),
      ...(categoryId != null ? { categoryId } : {}),
      ...(refinedWeightGrams != null ? { refinedWeightGrams: new Prisma.Decimal(refinedWeightGrams) } : {}),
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
    // المتوسط المرجح المتحرك المحفوظ على رصيد الفرع هو المصدر الأول (يُحدَّث مع كل إضافة
    // ويُصفَّر عند الصفر). الحساب التاريخي أدناه يبقى احتياطيًا لو المتوسط غير مبذور بعد.
    const stock = await tx.silverStock.findUnique({
      where: { branchId_type: { branchId, type: effective } },
    });
    const storedAvg = stock?.avgPricePerGram?.toNumber() ?? 0;
    const stockGrams = stock?.currentGrams?.toNumber() ?? 0;
    if (stockGrams > 0 && storedAvg > 0) return storedAvg;
    // رصيد صفر (صُرف كاملًا) → لا أساس تكلفة: الصفر هو النتيجة المطلوبة
    if (stockGrams <= 0) return 0;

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

