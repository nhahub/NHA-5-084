import type { Request, Response } from 'express';
import { Prisma, SilverType } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { resilientTransaction } from '../../lib/prisma.js';
import { getIo, emitToBranch } from '../../lib/socket.js';
import { round2, round3, moveSilver } from '../../lib/silver.js';
import type { SupplierPaymentInput, CreateInvoiceInput, UpdateInvoiceInput } from './supplier-invoices.schema.js';

type StockBcast = Map<number, Set<string>>;

function markStock(byBranch: StockBcast, branchId: number, type: string): void {
  let set = byBranch.get(branchId);
  if (!set) {
    set = new Set();
    byBranch.set(branchId, set);
  }
  set.add(type);
}

async function broadcastSilverStocks(byBranch: StockBcast): Promise<void> {
  if (byBranch.size === 0) return;
  const stocks = await prisma.silverStock.findMany({ where: { branchId: { in: [...byBranch.keys()] } } });
  for (const s of stocks) {
    if (byBranch.get(s.branchId)?.has(s.type)) {
      emitToBranch(s.branchId, 'silver-stock:updated', {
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

const INVOICE_INCLUDE = {
  supplier: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true } },
  items: true,
  terms: true,
  payments: { orderBy: { createdAt: 'asc' as const }, include: { silverLines: true } },
  advances: { orderBy: { createdAt: 'asc' as const }, include: { silverLines: true } },
} satisfies Prisma.SupplierInvoiceInclude;

type InvoiceWithRelations = Prisma.SupplierInvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

/** وزن خام يُخصص لسطر فضة: خام × العيار على أساس 925 */
function refinedWeightOf(weightGrams: number, carat: number): number {
  return round3((weightGrams / 925) * carat);
}

/** مجموع الوزن المحيّف لدفعة فضة — أسطر متعددة أو legacy (amount = محيّف أصلي) */
function silverRefinedOf(p: SupplierPaymentInput): number {
  if (Array.isArray(p.silverLines) && p.silverLines.length) {
    return round3(p.silverLines.reduce((s, l) => s + refinedWeightOf(Number(l.weightGrams), l.carat), 0));
  }
  return round3(Number(p.amount));
}

/** المبلغ المُحتسب للدفعة (وحدة المتبقي لكل طريقة) — الفضة تُحسب بالمحيّف 925 */
function effectiveAmountOf(p: SupplierPaymentInput): number {
  return p.method === 'SILVER' ? silverRefinedOf(p) : Number(p.amount);
}

function egpValueOf(p: SupplierPaymentInput): number {
  if (p.method === 'USD') return round2(p.amount * (p.usdRate ?? 0));
  if (p.method === 'SILVER') return round2(silverRefinedOf(p) * (p.silverPricePerGram ?? 0));
  return round2(p.amount);
}

/** منصوص الدفعات ناقص المقدم (لطريقته فقط) ناقص الدفعات الفعلية — لكل طريقة */
function remainingByMethodOf(
  terms: Array<{ method: string; amount: { toNumber(): number } }>,
  advances: Array<{ method: string; amount: { toNumber(): number } }>,
  payments: Array<{ method: string; amount: { toNumber(): number } }>,
): Record<string, number> {
  const rem: Record<string, number> = {};
  for (const t of terms) {
    const adv = advances
      .filter((a) => a.method === t.method)
      .reduce((s, a) => s + a.amount.toNumber(), 0);
    const paid = payments
      .filter((p) => p.method === t.method)
      .reduce((s, p) => s + p.amount.toNumber(), 0);
    rem[t.method] = round2(Math.max(0, t.amount.toNumber() - adv - paid));
  }
  return rem;
}

export function serializeInvoice(inv: InvoiceWithRelations) {
  const payments = inv.payments.filter((p) => !p.isAdvance);
  const remainingByMethod = remainingByMethodOf(inv.terms, inv.advances, payments);
  const fullyPaid = Object.values(remainingByMethod).every((v) => v <= 0.009);
  const paidAmount = round2(payments.reduce((a, p) => a + p.egpValue.toNumber(), 0));
  const total = round2(inv.terms.reduce((a, t) => a + Number(t.amount), 0));
  const remainingAmount = round2(Object.values(remainingByMethod).reduce((a, v) => a + Math.max(0, v), 0));
  const paidVsTotal = total > 0 ? round2(Math.min(100, (paidAmount / total) * 100)) : 0;

  return {
    id: inv.id,
    supplierId: inv.supplierId,
    supplier: inv.supplier,
    branchId: inv.branchId,
    branch: inv.branch,
    note: inv.note ?? null,
    total,
    advanceAmount: inv.advanceAmount.toNumber(),
    paidAmount,
    paidVsTotal,
    remainingAmount,
    createdAt: inv.createdAt,
    items: inv.items.map((i) => ({
      id: i.id,
      silverType: i.silverType,
      weightGrams: i.weightGrams.toNumber(),
      carat: i.carat?.toNumber() ?? null,
      categoryId: i.categoryId ?? null,
      refinedWeightGrams: i.refinedWeightGrams?.toNumber() ?? null,
      pricePerGram: i.pricePerGram.toNumber(),
      price: i.price.toNumber(),
    })),
    terms: inv.terms.map((t) => ({
      id: t.id,
      method: t.method,
      amount: t.amount.toNumber(),
    })),
    advances: inv.advances.map((a) => ({
      id: a.id,
      method: a.method,
      amount: a.amount.toNumber(),
      silverType: a.silverType ?? null,
      silverLines: (a as any).silverLines?.map((l: any) => ({
        id: l.id,
        silverType: l.silverType,
        categoryId: l.categoryId ?? null,
        carat: l.carat?.toNumber() ?? null,
        weightGrams: l.weightGrams.toNumber(),
        refinedWeightGrams: l.refinedWeightGrams.toNumber(),
      })) ?? [],
      usdRate: a.usdRate?.toNumber() ?? null,
      silverPricePerGram: a.silverPricePerGram?.toNumber() ?? null,
      egpValue: a.egpValue.toNumber(),
      note: a.note ?? null,
      createdAt: a.createdAt,
    })),
    payments: inv.payments.map((p) => ({
      id: p.id,
      method: p.method,
      amount: p.amount.toNumber(),
      silverType: p.silverType ?? null,
      silverLines: (p as any).silverLines?.map((l: any) => ({
        id: l.id,
        silverType: l.silverType,
        categoryId: l.categoryId ?? null,
        carat: l.carat?.toNumber() ?? null,
        weightGrams: l.weightGrams.toNumber(),
        refinedWeightGrams: l.refinedWeightGrams.toNumber(),
      })) ?? [],
      usdRate: p.usdRate?.toNumber() ?? null,
      silverPricePerGram: p.silverPricePerGram?.toNumber() ?? null,
      egpValue: p.egpValue.toNumber(),
      isAdvance: p.isAdvance,
      remainingBefore: p.remainingBefore,
      remainingAfter: p.remainingAfter,
      note: p.note ?? null,
      createdAt: p.createdAt,
    })),
    remainingByMethod,
    fullyPaid,
    totalEgpPaid: paidAmount,
  };
}

// ═══════════ إنشاء فاتورة مورد — استلام فضة + تقسيم + مقدم/دفعات فورية ═══════════

/** لقطة المتبقي (لكل طريقة) بعد السداد — يطرح النصوص − المقدمات (لطريقة كل مقدم) − الدفعات حتى لحظة معينة */
function remainingAfter(
  terms: Array<{ method: string; amount: number }>,
  advances: Array<{ method: string; amount: number }>,
  paymentsSoFar: Array<{ method: string; amount: number }>,
): Record<string, number> {
  const rem: Record<string, number> = {};
  for (const t of terms) {
    let remV = t.amount;
    for (const a of advances) if (a.method === t.method) remV -= Number(a.amount);
    for (const p of paymentsSoFar) if (p.method === t.method) remV -= Number(p.amount);
    rem[t.method] = round2(Math.max(0, remV));
  }
  return rem;
}

export async function createInvoice(req: Request, res: Response): Promise<void> {
  const supplierId = Number(req.params.id);
  const { branchId, items, terms, advance, payments = [], note } = req.body as CreateInvoiceInput;

  const [supplier, branch] = await Promise.all([
    prisma.supplier.findUnique({ where: { id: supplierId } }),
    prisma.branch.findUnique({ where: { id: branchId } }),
  ]);
  if (!supplier) throw new AppError(404, 'المورد غير موجود');
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  // تقسيم بطرق فريدة
  const termAmounts = new Map<string, number>();
  for (const t of terms) {
    if (termAmounts.has(t.method)) throw new AppError(400, `طريقة الدفع ${t.method} مكررة في التقسيم`);
    termAmounts.set(t.method, Number(t.amount));
  }

  // الدفعات الفورية — مع تطبيع مبلغ الفضة (المحيّف = المبلغ المحتسب للمتبقي)
  const allPayments: Array<SupplierPaymentInput> = payments.map((p) => ({
    ...p,
    amount: effectiveAmountOf(p),
  }));

  const paidByMethod = new Map<string, number>();
  for (const p of allPayments) {
    if (!termAmounts.has(p.method)) {
      throw new AppError(400, `طريقة الدفع ${p.method} غير منصوص عليها في التقسيم`);
    }
    const next = round2((paidByMethod.get(p.method) ?? 0) + effectiveAmountOf(p));
    if (next > (termAmounts.get(p.method) ?? 0)) {
      throw new AppError(
        400,
        `مدفوعات ${p.method} تتجاوز نصيبها في التقسيم — النصيب ${termAmounts.get(p.method)}`,
      );
    }
    paidByMethod.set(p.method, next);
  }

  // المقدم: يُدفع بطريقة منصوص عليها في الفاتورة ويُخصم من نصيب تلك الطريقة فقط
  const hasAdvance = !!advance && Number(advance.amount) > 0;
  const advNorm = hasAdvance ? { ...advance!, amount: effectiveAmountOf(advance!) } : null;
  const advAmount = advNorm ? advNorm.amount : 0;
  if (hasAdvance) {
    if (!termAmounts.has(advNorm!.method)) {
      throw new AppError(400, `طريقة الدفع ${advNorm!.method} للمقدم غير منصوص عليها في التقسيم`);
    }
    if (advAmount > (termAmounts.get(advNorm!.method) ?? 0)) {
      throw new AppError(
        400,
        `المقدم يتجاوز نصيب طريقته ${advNorm!.method} — النصيب ${termAmounts.get(advNorm!.method)}`,
      );
    }
  }
  const advanceEgp = hasAdvance ? egpValueOf(advNorm!) : 0;

  // حركات الفضة الخارجة (لكل سطر أسطري أو legacy):
  // خام × العيار على أساس 925 — يُخصم من الصنف/العيار المحدد
  const silverMoves: Array<{ type: SilverType; grams: number; carat?: number; categoryId?: number }> = [];
  if (hasAdvance && advNorm!.method === 'SILVER') {
    if (Array.isArray(advNorm!.silverLines) && advNorm!.silverLines!.length) {
      for (const l of advNorm!.silverLines!) {
        silverMoves.push({ type: l.silverType as SilverType, grams: round3(Number(l.weightGrams)), carat: l.carat, categoryId: l.categoryId });
      }
    } else if (advNorm!.silverType) {
      silverMoves.push({ type: advNorm!.silverType as SilverType, grams: round3(advAmount) });
    }
  }
  for (const p of allPayments) {
    if (p.method === 'SILVER') {
      if (Array.isArray(p.silverLines) && p.silverLines.length) {
        for (const l of p.silverLines!) {
          silverMoves.push({ type: l.silverType as SilverType, grams: round3(Number(l.weightGrams)), carat: l.carat, categoryId: l.categoryId });
        }
      } else if (p.silverType) {
        silverMoves.push({ type: p.silverType as SilverType, grams: round3(effectiveAmountOf(p)) });
      }
    }
  }

  const affectedStocks: StockBcast = new Map();

  const invoice = await resilientTransaction(async (tx) => {
    // الاستلام يزيد المخزون أولًا حتى تتوفر تغطية دفعات الفضة
    const invoiceItems = items.map((i) => {
      const w = round3(Number(i.weightGrams));
      const ppg = round2(Number(i.pricePerGram));
      const key = i.silverType as SilverType;
      return {
        silverType: key,
        weightGrams: new Prisma.Decimal(w),
        ...(i.carat != null ? { carat: new Prisma.Decimal(i.carat) } : {}),
        ...(i.categoryId != null ? { categoryId: i.categoryId } : {}),
        ...(i.refinedWeightGrams != null ? { refinedWeightGrams: new Prisma.Decimal(i.refinedWeightGrams) } : {}),
        pricePerGram: new Prisma.Decimal(ppg),
        price: new Prisma.Decimal(round2(w * ppg)),
      };
    });

    const created = await tx.supplierInvoice.create({
      data: {
        supplierId,
        branchId,
        note: note ?? null,
        advanceAmount: new Prisma.Decimal(advanceEgp),
        items: { create: invoiceItems },
        terms: { create: terms.map((t) => ({ method: t.method, amount: t.amount })) },
        advances: hasAdvance
          ? {
              create: {
                method: advNorm!.method,
                amount: advAmount,
                ...(advNorm!.silverType ? { silverType: advNorm!.silverType as SilverType } : {}),
                ...(advNorm!.usdRate != null ? { usdRate: advNorm!.usdRate } : {}),
                ...(advNorm!.silverPricePerGram != null ? { silverPricePerGram: advNorm!.silverPricePerGram } : {}),
                egpValue: advanceEgp,
                note: advNorm!.note ?? 'مقدم',
                ...(Array.isArray(advNorm!.silverLines) && advNorm!.silverLines!.length
                  ? {
                      silverLines: {
                        create: advNorm!.silverLines!.map((l) => ({
                          silverType: l.silverType,
                          ...(l.categoryId != null ? { categoryId: l.categoryId } : {}),
                          ...(l.carat != null ? { carat: l.carat } : {}),
                          weightGrams: new Prisma.Decimal(round3(Number(l.weightGrams))),
                          refinedWeightGrams: new Prisma.Decimal(refinedWeightOf(Number(l.weightGrams), l.carat)),
                        })),
                      },
                    }
                  : {}),
              },
            }
          : undefined,
        payments: {
          create: (() => {
            const soFar: Array<{ method: string; amount: number }> = [];
            return allPayments.map((p) => {
              const effAmt = effectiveAmountOf(p);
              const obj: any = {
                method: p.method,
                amount: effAmt,
                ...(p.silverType ? { silverType: p.silverType as SilverType } : {}),
                ...(p.usdRate != null ? { usdRate: p.usdRate } : {}),
                ...(p.silverPricePerGram != null ? { silverPricePerGram: p.silverPricePerGram } : {}),
                egpValue: egpValueOf(p),
                note: p.note ?? null,
              };
              if (allPayments.length > 0) {
                const before = remainingAfter(
                  terms.map((t) => ({ method: t.method, amount: Number(t.amount) })),
                  hasAdvance ? [{ method: advNorm!.method, amount: advAmount }] : [],
                  soFar,
                );
                const after = remainingAfter(
                  terms.map((t) => ({ method: t.method, amount: Number(t.amount) })),
                  hasAdvance ? [{ method: advNorm!.method, amount: advAmount }] : [],
                  [...soFar, p],
                );
                obj.remainingBefore = JSON.stringify(before);
                obj.remainingAfter = JSON.stringify(after);
                soFar.push({ method: p.method, amount: effAmt });
              }
              if (Array.isArray(p.silverLines) && p.silverLines.length) {
                obj.silverLines = {
                  create: p.silverLines.map((l) => ({
                    silverType: l.silverType,
                    ...(l.categoryId != null ? { categoryId: l.categoryId } : {}),
                    ...(l.carat != null ? { carat: l.carat } : {}),
                    weightGrams: new Prisma.Decimal(round3(Number(l.weightGrams))),
                    refinedWeightGrams: new Prisma.Decimal(refinedWeightOf(Number(l.weightGrams), l.carat)),
                  })),
                };
              }
              return obj;
            });
          })(),
        },
      },
    });

    // الاستلام: حركة لكل سطر لأن كل سطر قد يحمل عيارًا/صنفًا/وزنًا مُكرَّرًا مستقلة
    for (const it of invoiceItems) {
      const type = it.silverType as SilverType;
      markStock(affectedStocks, branchId, type);
      await moveSilver(tx, {
        branchId,
        type,
        deltaGrams: it.weightGrams.toNumber(),
        ...(it.carat != null ? { carat: it.carat.toNumber() } : {}),
        ...(it.categoryId != null ? { categoryId: it.categoryId } : {}),
        ...(it.refinedWeightGrams != null ? { refinedWeightGrams: it.refinedWeightGrams.toNumber() } : {}),
        reason: 'SUPPLIER_INVOICE_IN',
        docId: created.id,
        userId: req.user!.id,
        note: `فاتورة مورد #${created.id} — ${supplier.name}`,
      });
    }

    // الدفعات/Fire حركات الخصم لكل سطر فضي (مُحدَّد العيار/الصنف أو legacy)
    for (const mv of silverMoves) {
      if (mv.grams > 0) {
        markStock(affectedStocks, branchId, mv.type);
        await moveSilver(tx, {
          branchId,
          type: mv.type,
          deltaGrams: -mv.grams,
          ...(mv.carat != null ? { carat: mv.carat } : {}),
          ...(mv.categoryId != null ? { categoryId: mv.categoryId } : {}),
          reason: 'SUPPLIER_PAYMENT_OUT',
          docId: created.id,
          userId: req.user!.id,
          note: `دفعة فضة لمورد (${supplier.name}) — فاتورة #${created.id}`,
        });
      }
    }

    return tx.supplierInvoice.findUniqueOrThrow({
      where: { id: created.id },
      include: INVOICE_INCLUDE,
    });
  });

  const serialized = serializeInvoice(invoice);
  emitToBranch(branchId, 'invoice:created', { invoice: serialized });
  getIo().emit('suppliers:updated', {});
  await broadcastSilverStocks(affectedStocks);

  res.status(201).json({ invoice: serialized });
}

// ═══════════ سداد لاحق على الفاتورة ═══════════

export async function addInvoicePayments(req: Request, res: Response): Promise<void> {
  const invoiceId = Number(req.params.invoiceId);
  const { payments } = req.body as { payments: SupplierPaymentInput[] };
  const affectedStocks: StockBcast = new Map();

  await resilientTransaction(async (tx) => {
    // قفل الصف قبل قراءة المتبقي: يمنع دفعتين متزامنتين على نفس الفاتورة من رؤية نفس المتبقي (سباق السداد الزائد)
    await tx.$queryRaw`SELECT id FROM supplier_invoices WHERE id = ${invoiceId} FOR UPDATE`;
    const invoice = await tx.supplierInvoice.findUnique({
      where: { id: invoiceId },
      include: { terms: true, advances: true, payments: true, supplier: { select: { name: true } }, branch: { select: { id: true } } },
    });
    if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة');

    const advanceOf = (method: string) =>
      invoice.advances
        .filter((a) => a.method === method)
        .reduce((sum, a) => sum + a.amount.toNumber(), 0);
    const termAmounts = new Map<string, number>(invoice.terms.map((t) => [t.method, t.amount.toNumber()]));

    const soFar: Array<{ method: string; amount: number }> = [];
    const normPayments: Array<SupplierPaymentInput> = payments.map((p) => ({
      ...p,
      amount: effectiveAmountOf(p),
    }));
    for (const p of normPayments) {
      const already = invoice.payments
        .filter((x) => x.method === p.method && !x.isAdvance)
        .reduce((a, x) => a + x.amount.toNumber(), 0);
      const pending = normPayments
        .filter((x) => x.method === p.method && x !== p)
        .reduce((a, x) => a + Number(effectiveAmountOf(x)), 0);
      const next = round2(already + pending + effectiveAmountOf(p));
      const share = termAmounts.get(p.method);
      if (share === undefined) throw new AppError(400, `طريقة ${p.method} غير منصوص عليها في التقسيم`);
      const afterAdvance = round2((share ?? 0) - advanceOf(p.method));
      if (next > afterAdvance) {
        throw new AppError(400, `الدفعة تتجاوز المتبقي لطريقة ${p.method} — المتبقي ${round2(afterAdvance - already - pending)}`);
      }
    }

    for (const p of normPayments) {
      const advArr = invoice.advances.map((a) => ({ method: a.method, amount: a.amount.toNumber() }));
      const paidSoFar = [
        ...invoice.payments.filter((x) => !x.isAdvance).map((x) => ({ method: x.method, amount: x.amount.toNumber() })),
        ...soFar,
      ];
      const before = remainingAfter(
        invoice.terms.map((t) => ({ method: t.method, amount: t.amount.toNumber() })),
        advArr,
        paidSoFar,
      );
      const after = {
        ...before,
        [p.method]: round2(Math.max(0, (before[p.method] ?? 0) - effectiveAmountOf(p))),
      };
      soFar.push({ method: p.method, amount: effectiveAmountOf(p) });

      await tx.supplierInvoicePayment.create({
        data: {
          invoiceId,
          method: p.method,
          amount: effectiveAmountOf(p),
          ...(p.silverType ? { silverType: p.silverType as SilverType } : {}),
          ...(p.usdRate != null ? { usdRate: p.usdRate } : {}),
          ...(p.silverPricePerGram != null ? { silverPricePerGram: p.silverPricePerGram } : {}),
          egpValue: egpValueOf(p),
          remainingBefore: JSON.stringify(before),
          remainingAfter: JSON.stringify(after),
          note: p.note ?? null,
          ...(Array.isArray(p.silverLines) && p.silverLines.length
            ? {
                silverLines: {
                  create: p.silverLines.map((l) => ({
                    silverType: l.silverType,
                    ...(l.categoryId != null ? { categoryId: l.categoryId } : {}),
                    ...(l.carat != null ? { carat: l.carat } : {}),
                    weightGrams: new Prisma.Decimal(round3(Number(l.weightGrams))),
                    refinedWeightGrams: new Prisma.Decimal(refinedWeightOf(Number(l.weightGrams), l.carat)),
                  })),
                },
              }
            : {}),
        },
      });

      if (p.method === 'SILVER') {
        const moves: Array<{ type: SilverType; grams: number; carat?: number; categoryId?: number }> = [];
        if (Array.isArray(p.silverLines) && p.silverLines.length) {
          for (const l of p.silverLines!) {
            moves.push({ type: l.silverType as SilverType, grams: round3(Number(l.weightGrams)), carat: l.carat, categoryId: l.categoryId });
          }
        } else if (p.silverType) {
          markStock(affectedStocks, invoice.branch.id, p.silverType);
          moves.push({ type: p.silverType as SilverType, grams: round3(effectiveAmountOf(p)) });
        }
        for (const mv of moves) {
          markStock(affectedStocks, invoice.branch.id, mv.type);
          await moveSilver(tx, {
            branchId: invoice.branch.id,
            type: mv.type,
            deltaGrams: -mv.grams,
            ...(mv.carat != null ? { carat: mv.carat } : {}),
            ...(mv.categoryId != null ? { categoryId: mv.categoryId } : {}),
            reason: 'SUPPLIER_PAYMENT_OUT',
            docId: invoiceId,
            userId: req.user!.id,
            note: `دفعة فضة لمورد (${invoice.supplier.name}) — فاتورة #${invoiceId}`,
          });
        }
      }
    }
  });

  const updated = await prisma.supplierInvoice.findUnique({
    where: { id: invoiceId },
    include: INVOICE_INCLUDE,
  });
  const serialized = serializeInvoice(updated!);

  emitToBranch(serialized.branchId, 'invoice:paid', { invoice: serialized });
  getIo().emit('suppliers:updated', {});
  await broadcastSilverStocks(affectedStocks);
  res.json({ invoice: serialized });
}

// ═══════════ تعديل الفاتورة / تعديل دفعة ═══════════

type SilverMove = { type: SilverType; grams: number; carat?: number; categoryId?: number };

type StoredSilverable = {
  method: string;
  silverType?: string | null;
  amount: { toNumber(): number };
  silverLines?: Array<{
    silverType: string;
    carat?: number | { toNumber(): number } | null;
    weightGrams: { toNumber(): number };
    categoryId?: number | null;
  }> | null;
};

/** تحويل عيار (رقم أو Decimal) إلى رقم */
function numOf(x: number | { toNumber(): number } | null | undefined): number | undefined {
  if (x == null) return undefined;
  return typeof x === 'number' ? x : x.toNumber();
}

/** حركات خصم الفضة لدفعة/مقدم مخزَّن في قاعدة البيانات */
function silverMovesOfStored(sql: StoredSilverable): SilverMove[] {
  if (sql.method !== 'SILVER') return [];
  const lines = Array.isArray(sql.silverLines) && sql.silverLines.length ? sql.silverLines : [];
  if (lines.length) {
    return lines.map((l) => ({
      type: l.silverType as SilverType,
      grams: round3(l.weightGrams.toNumber()),
      ...(l.carat != null ? { carat: numOf(l.carat) } : {}),
      ...(l.categoryId != null ? { categoryId: l.categoryId } : {}),
    }));
  }
  if (sql.silverType) return [{ type: sql.silverType as SilverType, grams: round3(sql.amount.toNumber()) }];
  return [];
}

/**
 * عكس كل حركات الفضة الخاصة بالفاتورة (استلام + مقدم + دفعات) وحذف أصولها.
 * الترتيب حاسم: نُعيد أولًا حركات الخصم (OUT — سداد/مقدم) لترتفع الأرصدة،
 * ثم نعكس حركات الاستلام (IN)ෆgültiنخصمها. هذا يمنع خطأ "رصيد غير كافٍ"
 * لأن الأصناف لا تُخصَّم قبل إعادة تغطية المدفوعات.
 */
async function reverseInvoiceMovements(
  tx: ReturnType<typeof prisma.$transaction> extends never ? never : any,
  invoiceId: number,
  userId: number,
  affectedStocks: StockBcast,
): Promise<void> {
  const movements = await tx.silverMovement.findMany({
    where: { docId: invoiceId, reason: { in: ['SUPPLIER_INVOICE_IN', 'SUPPLIER_PAYMENT_OUT'] } },
  });
  // ترتيب: أولاً الحركات التي سحبت من المخزون (deltaGrams < 0 = OUT)
  // → عكسها يُعيد المخزون (+)، ثم حركات الإدخال (deltaGrams > 0 = IN)
  // → عكسها تُخصم من المخزون (−).
  // هذا يضمن توفر الرصيد قبل الخصم.
  const sorted = [...movements].sort((a, b) => {
    const da = a.deltaGrams.toNumber();
    const db = b.deltaGrams.toNumber();
    // OUT (سالب) أولاً ← عكسها موجب (إعادة)
    if (da < 0 && db >= 0) return -1;
    if (da >= 0 && db < 0) return 1;
    return 0;
  });
  for (const m of sorted) {
    markStock(affectedStocks, m.branchId, m.type);
    await moveSilver(tx, {
      branchId: m.branchId,
      type: m.type,
      deltaGrams: -m.deltaGrams.toNumber(),
      ...(m.carat != null ? { carat: m.carat.toNumber() } : {}),
      ...(m.categoryId != null ? { categoryId: m.categoryId } : {}),
      reason: 'MANUAL',
      userId,
      note: `عكس تعديل فاتورة مورد #${invoiceId}`,
    });
    await tx.silverMovement.delete({ where: { id: m.id } });
  }
}

/** إعادة تطبيق حركات الفضة بعد التعديل: الاستلام ثم المقدم ثم الدفعات (بالترتيب الزمني) */
async function reapplyInvoiceSilver(
  tx: any,
  invoiceId: number,
  branchId: number,
  supplierName: string,
  userId: number,
  affectedStocks: StockBcast,
  opts: {
    items: Array<{
      silverType: SilverType;
      weightGrams: number;
      carat?: number | null;
      categoryId?: number | null;
      refinedWeightGrams?: number | null;
    }>;
    advance?: StoredSilverable | null;
    payments: Array<StoredSilverable>;
  },
): Promise<void> {
  for (const it of opts.items) {
    markStock(affectedStocks, branchId, it.silverType);
    await moveSilver(tx, {
      branchId,
      type: it.silverType,
      deltaGrams: it.weightGrams,
      ...(it.carat != null ? { carat: it.carat } : {}),
      ...(it.categoryId != null ? { categoryId: it.categoryId } : {}),
      ...(it.refinedWeightGrams != null ? { refinedWeightGrams: it.refinedWeightGrams } : {}),
      reason: 'SUPPLIER_INVOICE_IN',
      docId: invoiceId,
      userId,
      note: `فاتورة مورد #${invoiceId} — ${supplierName}`,
    });
  }
  const outSeq: Array<StoredSilverable> = [];
  if (opts.advance) outSeq.push(opts.advance);
  outSeq.push(...opts.payments);
  for (const p of outSeq) {
    for (const mv of silverMovesOfStored(p)) {
      markStock(affectedStocks, branchId, mv.type);
      await moveSilver(tx, {
        branchId,
        type: mv.type,
        deltaGrams: -mv.grams,
        ...(mv.carat != null ? { carat: mv.carat } : {}),
        ...(mv.categoryId != null ? { categoryId: mv.categoryId } : {}),
        reason: 'SUPPLIER_PAYMENT_OUT',
        docId: invoiceId,
        userId,
        note: `دفعة فضة لمورد (${supplierName}) — فاتورة #${invoiceId}`,
      });
    }
  }
}

/** تعديل فاتورة كامل: بنود/تقسيم/مقدم/ملاحظة/فرع — الدفعات السابقة محفوظة كما هي */
export async function updateInvoice(req: Request, res: Response): Promise<void> {
  const invoiceId = Number(req.params.invoiceId);
  const { branchId, items, terms, advance, note } = req.body as UpdateInvoiceInput;

  const [invoice, branch] = await Promise.all([
    prisma.supplierInvoice.findUnique({ where: { id: invoiceId }, include: INVOICE_INCLUDE }),
    prisma.branch.findUnique({ where: { id: branchId } }),
  ]);
  if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة');
  if (!branch) throw new AppError(404, 'الفرع غير موجود');
  const supplierName = invoice.supplier?.name ?? '';

  // تقسيم بطرق فريدة
  const termAmounts = new Map<string, number>();
  for (const t of terms) {
    if (termAmounts.has(t.method)) throw new AppError(400, `طريقة الدفع ${t.method} مكررة في التقسيم`);
    termAmounts.set(t.method, Number(t.amount));
  }

  // المقدم الجديد بعد التطبيع
  const hasAdvance = !!advance && Number(advance.amount) > 0;
  const advNorm = hasAdvance ? { ...advance!, amount: effectiveAmountOf(advance!) } : null;
  const advAmount = advNorm ? advNorm.amount : 0;
  if (hasAdvance) {
    if (!termAmounts.has(advNorm!.method)) {
      throw new AppError(400, `طريقة الدفع ${advNorm!.method} للمقدم غير منصوص عليها في التقسيم`);
    }
    if (advAmount > (termAmounts.get(advNorm!.method) ?? 0)) {
      throw new AppError(400, `المقدم يتجاوز نصيب طريقته ${advNorm!.method} — النصيب ${termAmounts.get(advNorm!.method)}`);
    }
  }
  const advanceEgp = hasAdvance ? egpValueOf(advNorm!) : 0;

  // الدفعات محفوظة — لا يُسمح بتخفيض النصوص دون ما سُدد فعلًا لكل طريقة
  const paymentsKept = invoice.payments.filter((p) => !p.isAdvance);
  const paidByMethod = new Map<string, number>();
  for (const p of paymentsKept) {
    if (!invoice.terms.some((t) => t.method === p.method)) continue;
    paidByMethod.set(p.method, round2((paidByMethod.get(p.method) ?? 0) + p.amount.toNumber()));
  }
  for (const [m, paid] of paidByMethod) {
    const totalNeeded = round2(paid + (hasAdvance && advNorm!.method === m ? advAmount : 0));
    const share = termAmounts.get(m);
    if (share === undefined) {
      throw new AppError(400, `طريقة الدفع ${m} مسدَّد بها ولا يمكن إزالتها من التقسيم`);
    }
    if (totalNeeded > share + 0.009) {
      throw new AppError(400, `لا يمكن تخفيض نصيب طريقة ${m} دون ما سُدد بالفعل — المسدد ${totalNeeded} والنصيب ${share}`);
    }
  }

  const invoiceItems = items.map((i) => {
    const w = round3(Number(i.weightGrams));
    const ppg = round2(Number(i.pricePerGram));
    const key = i.silverType as SilverType;
    return {
      silverType: key,
      weightGrams: new Prisma.Decimal(w),
      ...(i.carat != null ? { carat: new Prisma.Decimal(i.carat) } : {}),
      ...(i.categoryId != null ? { categoryId: i.categoryId } : {}),
      ...(i.refinedWeightGrams != null ? { refinedWeightGrams: new Prisma.Decimal(i.refinedWeightGrams) } : {}),
      pricePerGram: new Prisma.Decimal(ppg),
      price: new Prisma.Decimal(round2(w * ppg)),
    };
  });

  const affectedStocks: StockBcast = new Map();

  await resilientTransaction(async (tx) => {
    // قفل صف الفاتورة: يمنع سدادًا متزامنًا أثناء التعديل
    await tx.$queryRaw`SELECT id FROM supplier_invoices WHERE id = ${invoiceId} FOR UPDATE`;

    // أعد قراءة الدفعات/المقدمات والبنود من داخل المعاملة لضمان أحدث حالة
    const cur = await tx.supplierInvoice.findUnique({ where: { id: invoiceId }, include: INVOICE_INCLUDE });
    if (!cur) throw new AppError(404, 'الفاتورة غير موجودة');

    // (1) عكس أثر الفاتورة القديم بالكامل (بنود + مقدم + دفعات) وحذف سطور الحركات الأصلية
    await reverseInvoiceMovements(tx, invoiceId, req.user!.id, affectedStocks);

    // (2) حذف البنود والتقسيم والمقدم القديم — الدفعات تُحفظ
    await tx.supplierInvoiceItem.deleteMany({ where: { invoiceId } });
    await tx.supplierInvoiceTerm.deleteMany({ where: { invoiceId } });
    await tx.supplierInvoiceAdvance.deleteMany({ where: { invoiceId } });

    // (3) تحديث بيانات الفاتورة نفسها
    await tx.supplierInvoice.update({
      where: { id: invoiceId },
      data: { branchId, note: note ?? null, advanceAmount: new Prisma.Decimal(advanceEgp) },
    });

    // (4) إعادة إنشاء البنود (بلا دفعات)
    await tx.supplierInvoiceItem.createMany({ data: invoiceItems.map((it) => ({ ...it, invoiceId })) });
    await tx.supplierInvoiceTerm.createMany({ data: terms.map((t) => ({ method: t.method, amount: t.amount, invoiceId })) });

    // (5) إعادة إنشاء المقدم (سطر واحد مع أسطره الفضة)
    if (hasAdvance) {
      await tx.supplierInvoiceAdvance.create({
        data: {
          invoiceId,
          method: advNorm!.method,
          amount: advAmount,
          ...(advNorm!.silverType ? { silverType: advNorm!.silverType as SilverType } : {}),
          ...(advNorm!.usdRate != null ? { usdRate: advNorm!.usdRate } : {}),
          ...(advNorm!.silverPricePerGram != null ? { silverPricePerGram: advNorm!.silverPricePerGram } : {}),
          egpValue: advanceEgp,
          note: advNorm!.note ?? 'مقدم',
          ...(Array.isArray(advNorm!.silverLines) && advNorm!.silverLines!.length
            ? {
                silverLines: {
                  create: advNorm!.silverLines!.map((l) => ({
                    silverType: l.silverType,
                    ...(l.categoryId != null ? { categoryId: l.categoryId } : {}),
                    ...(l.carat != null ? { carat: l.carat } : {}),
                    weightGrams: new Prisma.Decimal(round3(Number(l.weightGrams))),
                    refinedWeightGrams: new Prisma.Decimal(refinedWeightOf(Number(l.weightGrams), l.carat)),
                  })),
                },
              }
            : {}),
        },
      });
    }

    // (6) إعادة تطبيق الأرصدة: بنود جديدة + مقدم جديد + الدفعات المحفوظة (بحركاتها المخزنة)
    const newAdv: StoredSilverable | null = hasAdvance
      ? {
          method: advNorm!.method,
          amount: { toNumber: () => advNorm!.amount },
          silverType: advNorm!.silverType ?? null,
          silverLines: Array.isArray(advNorm!.silverLines) && advNorm!.silverLines.length ? silverMovesToStored(advNorm!) : [],
        }
      : null;
    await reapplyInvoiceSilver(tx, invoiceId, branchId, supplierName, req.user!.id, affectedStocks, {
      items: invoiceItems.map((it) => ({
        silverType: it.silverType,
        weightGrams: it.weightGrams.toNumber(),
        ...(it.carat != null ? { carat: it.carat.toNumber() } : {}),
        ...(it.categoryId != null ? { categoryId: it.categoryId } : {}),
        ...(it.refinedWeightGrams != null ? { refinedWeightGrams: it.refinedWeightGrams.toNumber() } : {}),
      })),
      advance: newAdv,
      payments: cur.payments.map((p) => ({
        method: p.method,
        amount: p.amount,
        silverType: p.silverType ?? null,
        silverLines: (p as any).silverLines ?? [],
      })),
    });
  });

  const updated = await prisma.supplierInvoice.findUnique({ where: { id: invoiceId }, include: INVOICE_INCLUDE });
  const serialized = serializeInvoice(updated!);

  emitToBranch(serialized.branchId, 'invoice:created', { invoice: serialized });
  getIo().emit('suppliers:updated', {});
  await broadcastSilverStocks(affectedStocks);
  res.json({ invoice: serialized });
}

/** تحويل حركات إدخال إلى صورة مخزنة (سيلفر لاين) لإعادة التطبيق */
function silverMovesToStored(p: SupplierPaymentInput): Array<{ silverType: string; carat?: number | null; weightGrams: { toNumber(): number }; categoryId?: number | null }> {
  return p.silverLines!.map((l) => ({
    silverType: l.silverType,
    ...(l.categoryId != null ? { categoryId: l.categoryId } : {}),
    ...(l.carat != null ? { carat: l.carat } : {}),
    weightGrams: { toNumber: () => round3(Number(l.weightGrams)) },
  }));
}

/** تعديل دفعة مُسجلة على الفاتورة — يُعكس حركات الخصم القديمة ثم يُطبق الجديدة فقط
 *  (لا يمس حركات الاستلام IN — البنود لا تتغير عند تعديل دفعة) */
export async function updateInvoicePayment(req: Request, res: Response): Promise<void> {
  const invoiceId = Number(req.params.invoiceId);
  const paymentId = Number(req.params.paymentId);
  const body = req.body as SupplierPaymentInput;
  const affectedStocks: StockBcast = new Map();

  const input: SupplierPaymentInput = { ...body, amount: effectiveAmountOf(body) };

  await resilientTransaction(async (tx) => {
    // قفل صف الفاتورة: يمنع سدادًا متزامنًا أثناء التعديل
    await tx.$queryRaw`SELECT id FROM supplier_invoices WHERE id = ${invoiceId} FOR UPDATE`;
    const invoice = await tx.supplierInvoice.findUnique({
      where: { id: invoiceId },
      include: { terms: true, advances: true, payments: { include: { silverLines: true } }, items: true, supplier: { select: { name: true } }, branch: { select: { id: true } } },
    });
    if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة');
    const target = invoice.payments.find((p) => p.id === paymentId);
    if (!target) throw new AppError(404, 'الدفعة غير موجودة');

    const advanceOf = (method: string) =>
      invoice.advances
        .filter((a) => a.method === method)
        .reduce((sum, a) => sum + a.amount.toNumber(), 0);
    const termAmounts = new Map<string, number>(invoice.terms.map((t) => [t.method, t.amount.toNumber()]));

    // التحقق: الدفعات الأخرى + المقدم للطريقة لا تتجاوز النصيب
    const share = termAmounts.get(input.method);
    if (share === undefined) throw new AppError(400, `طريقة ${input.method} غير منصوص عليها في التقسيم`);
    const already = invoice.payments
      .filter((x) => x.method === input.method && !x.isAdvance && x.id !== paymentId)
      .reduce((a, x) => a + x.amount.toNumber(), 0);
    const afterAdvance = round2((share ?? 0) - advanceOf(input.method));
    const next = round2(already + input.amount);
    if (next > afterAdvance) {
      throw new AppError(400, `الدفعة تتجاوز المتبقي لطريقة ${input.method} — المتبقي ${round2(afterAdvance - already)}`);
    }

    // ──── (1) عكس حركات الخصم القديمة فقط (SUPPLIER_PAYMENT_OUT) — لا نمس حركات الاستلام ────
    const paymentMovements = await tx.silverMovement.findMany({
      where: { docId: invoiceId, reason: 'SUPPLIER_PAYMENT_OUT' },
    });
    // ترتيب: الأكبر سالبًا (أكبر إعادة) أولًا — لا مؤثر عمليًا لكنه منظم
    const sortedPaymentMovements = [...paymentMovements].sort((a, b) => a.deltaGrams.toNumber() - b.deltaGrams.toNumber());
    for (const m of sortedPaymentMovements) {
      markStock(affectedStocks, m.branchId, m.type);
      await moveSilver(tx, {
        branchId: m.branchId,
        type: m.type,
        deltaGrams: -m.deltaGrams.toNumber(),
        ...(m.carat != null ? { carat: m.carat.toNumber() } : {}),
        ...(m.categoryId != null ? { categoryId: m.categoryId } : {}),
        reason: 'MANUAL',
        userId: req.user!.id,
        note: `عكس تعديل دفعة #${paymentId} فاتورة مورد #${invoiceId}`,
      });
      await tx.silverMovement.delete({ where: { id: m.id } });
    }

    // ──── (2) تحديث صف الدفعة مع استبدال سطور الفضة ────
    await tx.supplierInvoicePayment.update({
      where: { id: paymentId },
      data: {
        method: input.method,
        amount: input.amount,
        ...(input.silverType ? { silverType: input.silverType as SilverType } : {}),
        ...(input.usdRate != null ? { usdRate: input.usdRate } : {}),
        ...(input.silverPricePerGram != null ? { silverPricePerGram: input.silverPricePerGram } : {}),
        egpValue: egpValueOf(input),
        note: input.note ?? null,
      },
    });
    await tx.supplierInvoiceSilverLine.deleteMany({ where: { paymentId } });
    if (Array.isArray(input.silverLines) && input.silverLines.length) {
      await tx.supplierInvoiceSilverLine.createMany({
        data: input.silverLines.map((l) => ({
          paymentId,
          silverType: l.silverType,
          ...(l.categoryId != null ? { categoryId: l.categoryId } : {}),
          ...(l.carat != null ? { carat: l.carat } : {}),
          weightGrams: new Prisma.Decimal(round3(Number(l.weightGrams))),
          refinedWeightGrams: new Prisma.Decimal(refinedWeightOf(Number(l.weightGrams), l.carat)),
        })),
      });
    }

    // ──── (3) إعادة تطبيق حركات الخصم فقط (مقدم + جميع الدفعات بالترتيب الأصلي) ────
    const edited: StoredSilverable = {
      method: input.method,
      amount: { toNumber: () => input.amount },
      silverType: input.silverType ?? null,
      silverLines:
        Array.isArray(input.silverLines) && input.silverLines.length
          ? input.silverLines.map((l) => ({
              silverType: l.silverType,
              ...(l.carat != null ? { carat: l.carat } : {}),
              ...(l.categoryId != null ? { categoryId: l.categoryId } : {}),
              weightGrams: { toNumber: () => round3(Number(l.weightGrams)) },
            }))
          : [],
    };
    const orderedPayments: StoredSilverable[] = invoice.payments.map((p) =>
      p.id === paymentId ? edited : { method: p.method, amount: p.amount, silverType: p.silverType ?? null, silverLines: (p as any).silverLines ?? [] },
    );

    const advance: StoredSilverable | null = invoice.advances.length
      ? { method: invoice.advances[0].method, amount: invoice.advances[0].amount, silverType: invoice.advances[0].silverType ?? null, silverLines: (invoice.advances[0] as any).silverLines ?? [] }
      : null;

    // تطبيق المقدم ثم الدفعات (بالترتيب الزمني) — فقط SUPPLIER_PAYMENT_OUT
    const outSeq: Array<StoredSilverable> = [];
    if (advance) outSeq.push(advance);
    outSeq.push(...orderedPayments);
    for (const p of outSeq) {
      for (const mv of silverMovesOfStored(p)) {
        markStock(affectedStocks, invoice.branch?.id ?? 0, mv.type);
        await moveSilver(tx, {
          branchId: invoice.branch?.id ?? 0,
          type: mv.type,
          deltaGrams: -mv.grams,
          ...(mv.carat != null ? { carat: mv.carat } : {}),
          ...(mv.categoryId != null ? { categoryId: mv.categoryId } : {}),
          reason: 'SUPPLIER_PAYMENT_OUT',
          docId: invoiceId,
          userId: req.user!.id,
          note: `دفعة فضة لمورد (${invoice.supplier?.name ?? ''}) — فاتورة #${invoiceId}`,
        });
      }
    }
  });

  const updated = await prisma.supplierInvoice.findUnique({ where: { id: invoiceId }, include: INVOICE_INCLUDE });
  const serialized = serializeInvoice(updated!);

  emitToBranch(serialized.branchId, 'invoice:paid', { invoice: serialized });
  getIo().emit('suppliers:updated', {});
  await broadcastSilverStocks(affectedStocks);
  res.json({ invoice: serialized });
}

// ═══════════ القوائم والتفاصيل والحذف النهائي ═══════════

export async function listSupplierInvoices(req: Request, res: Response): Promise<void> {
  const supplierId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;
  const branchId = req.query.branchId ? Number(req.query.branchId) : undefined;

  const where: Prisma.SupplierInvoiceWhereInput = {
    supplierId,
    ...(branchId ? { branchId } : {}),
  };

  const [total, invoices] = await Promise.all([
    prisma.supplierInvoice.count({ where }),
    prisma.supplierInvoice.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: INVOICE_INCLUDE,
    }),
  ]);

  res.json({
    items: invoices.map(serializeInvoice),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

export async function getInvoice(req: Request, res: Response): Promise<void> {
  const invoiceId = Number(req.params.invoiceId);
  const invoice = await prisma.supplierInvoice.findUnique({
    where: { id: invoiceId },
    include: INVOICE_INCLUDE,
  });
  if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة');
  res.json({ invoice: serializeInvoice(invoice) });
}

export async function deleteInvoice(req: Request, res: Response): Promise<void> {
  const invoiceId = Number(req.params.invoiceId);
  const invoice = await prisma.supplierInvoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة');
  const affectedStocks: StockBcast = new Map();

  await resilientTransaction(async (tx) => {
    // قفل صف الفاتورة: يمنع سدادًا متزامنًا أثناء الحذف (سباق على الأرصدة/المتبقي)
    await tx.$queryRaw`SELECT id FROM supplier_invoices WHERE id = ${invoiceId} FOR UPDATE`;

    // حركات الفضة التي أحدثتها الفاتورة (استلام فضة/دفعة فضة) — يجب عكس أثرها على الأرصدة
    const movements = await tx.silverMovement.findMany({
      where: {
        docId: invoiceId,
        reason: { in: ['SUPPLIER_INVOICE_IN', 'SUPPLIER_PAYMENT_OUT'] },
      },
    });
    // ترتيب: أولاً حركات الخصم (OUT) → عكسها إعادة للمخزون، ثم حركات الإدخال (IN) → عكسها خصم
    const sortedDel = [...movements].sort((a, b) => {
      const da = a.deltaGrams.toNumber();
      const db = b.deltaGrams.toNumber();
      if (da < 0 && db >= 0) return -1;
      if (da >= 0 && db < 0) return 1;
      return 0;
    });

    for (const m of sortedDel) {
      // عكس عكسيًا: ما أضافته الفاتورة يُخصم، وما سددته الفضة يُعاد
      markStock(affectedStocks, m.branchId, m.type);
      await moveSilver(tx, {
        branchId: m.branchId,
        type: m.type,
        deltaGrams: -m.deltaGrams.toNumber(),
        ...(m.carat != null ? { carat: m.carat.toNumber() } : {}),
        ...(m.categoryId != null ? { categoryId: m.categoryId } : {}),
        reason: 'MANUAL',
        userId: req.user!.id,
        note: `عكس حذف فاتورة مورد #${invoiceId}`,
      });
      await tx.silverMovement.delete({ where: { id: m.id } });
    }

    await tx.supplierInvoice.delete({ where: { id: invoiceId } }); // Cascade للأسطر والتقسيم والدفعات
  });

  getIo().emit('suppliers:updated', {});
  await broadcastSilverStocks(affectedStocks);
  res.json({ message: 'تم حذف الفاتورة نهائيًا' });
}

// ملخص رصيد مورد عبر كل فواتيره
export async function supplierBalanceSummary(supplierId: number) {
  const invoices = await prisma.supplierInvoice.findMany({
    where: { supplierId },
    include: { terms: true, payments: true },
  });
  const balanceByMethod: Record<string, number> = {};
  let invoiceCount = 0;
  for (const inv of invoices) {
    invoiceCount += 1;
    for (const t of inv.terms) {
      const paid = inv.payments
        .filter((p) => p.method === t.method)
        .reduce((a, p) => a + p.amount.toNumber(), 0);
      const rem = round2(Math.max(0, t.amount.toNumber() - paid));
      if (rem > 0) balanceByMethod[t.method] = round2((balanceByMethod[t.method] ?? 0) + rem);
    }
  }
  return { invoiceCount, balanceByMethod, hasDebt: Object.values(balanceByMethod).some((v) => v > 0) };
}