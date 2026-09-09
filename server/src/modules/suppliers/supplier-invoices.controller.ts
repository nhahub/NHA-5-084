import type { Request, Response } from 'express';
import { Prisma, SilverType } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { resilientTransaction } from '../../lib/prisma.js';
import { getIo, emitToBranch } from '../../lib/socket.js';
import { round2, round3, moveSilver } from '../../lib/silver.js';
import type { SupplierPaymentInput, CreateInvoiceInput } from './supplier-invoices.schema.js';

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
  payments: { orderBy: { createdAt: 'asc' as const } },
  advances: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.SupplierInvoiceInclude;

type InvoiceWithRelations = Prisma.SupplierInvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

function egpValueOf(p: SupplierPaymentInput): number {
  if (p.method === 'USD') return round2(p.amount * (p.usdRate ?? 0));
  if (p.method === 'SILVER') return round2(p.amount * (p.silverPricePerGram ?? 0));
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

  // الدفعات الفورية المذكورة في التقسيم فقط — يجب أن تنتمي للتقسيم ولا تتجاوز نصيبها
  const allPayments: Array<SupplierPaymentInput> = payments.map((p) => ({ ...p }));

  const paidByMethod = new Map<string, number>();
  for (const p of allPayments) {
    if (!termAmounts.has(p.method)) {
      throw new AppError(400, `طريقة الدفع ${p.method} غير منصوص عليها في التقسيم`);
    }
    const next = round2((paidByMethod.get(p.method) ?? 0) + Number(p.amount));
    if (next > (termAmounts.get(p.method) ?? 0)) {
      throw new AppError(
        400,
        `مدفوعات ${p.method} تتجاوز نصيبها في التقسيم — النصيب ${termAmounts.get(p.method)}`,
      );
    }
    paidByMethod.set(p.method, next);
  }

  // المقدم: يُدفع بطريقة منصوص عليها في الفاتورة ويُخصم من نصيب تلك الطريقة فقط،
  // ويظل سجلًا مستقلًا (مقدم) وليس دفعة.
  const hasAdvance = !!advance && Number(advance.amount) > 0;
  const advAmount = hasAdvance ? Number(advance!.amount) : 0;
  if (hasAdvance) {
    if (!termAmounts.has(advance!.method)) {
      throw new AppError(400, `طريقة الدفع ${advance!.method} للمقدم غير منصوص عليها في التقسيم`);
    }
    if (advAmount > (termAmounts.get(advance!.method) ?? 0)) {
      throw new AppError(
        400,
        `المقدم يتجاوز نصيب طريقته ${advance!.method} — النصيب ${termAmounts.get(advance!.method)}`,
      );
    }
  }
  const advanceEgp = hasAdvance ? egpValueOf(advance!) : 0;

  // صافي حركات الفضة: استلام الأصناف − دفعات الفضة للمورد (المقدم يُخرج فضة صلبة دون تسجيل دفعة)
  const silverOut = new Map<SilverType, number>();
  if (hasAdvance && advance!.method === 'SILVER' && advance!.silverType) {
    const t = advance!.silverType as SilverType;
    silverOut.set(t, round3((silverOut.get(t) ?? 0) + Number(advance!.amount)));
  }
  for (const p of allPayments) {
    if (p.method === 'SILVER' && p.silverType) {
      silverOut.set(
        p.silverType as SilverType,
        round3((silverOut.get(p.silverType as SilverType) ?? 0) + Number(p.amount)),
      );
    }
  }

  const affectedStocks: StockBcast = new Map();

  const invoice = await resilientTransaction(async (tx) => {
    // الاستلام يزيد المخزون أولًا حتى تتوفر تغطية دفعات الفضة
    let itemNet: Record<SilverType, number> = {} as never;
    const invoiceItems = items.map((i) => {
      const w = round3(Number(i.weightGrams));
      const ppg = round2(Number(i.pricePerGram));
      const key = i.silverType as SilverType;
      itemNet[key] = round3((itemNet[key] ?? 0) + w);
      return {
        silverType: key,
        weightGrams: new Prisma.Decimal(w),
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
                method: advance!.method,
                amount: advAmount,
                ...(advance!.silverType ? { silverType: advance!.silverType as SilverType } : {}),
                ...(advance!.usdRate != null ? { usdRate: advance!.usdRate } : {}),
                ...(advance!.silverPricePerGram != null ? { silverPricePerGram: advance!.silverPricePerGram } : {}),
                egpValue: advanceEgp,
                note: advance!.note ?? 'مقدم',
              },
            }
          : undefined,
        payments: {
          create: (() => {
            const soFar: Array<{ method: string; amount: number }> = [];
            return allPayments.map((p) => {
              const obj: any = {
                method: p.method,
                amount: p.amount,
                ...(p.silverType ? { silverType: p.silverType as SilverType } : {}),
                ...(p.usdRate != null ? { usdRate: p.usdRate } : {}),
                ...(p.silverPricePerGram != null ? { silverPricePerGram: p.silverPricePerGram } : {}),
                egpValue: egpValueOf(p),
                note: p.note ?? null,
              };
              if (allPayments.length > 0) {
                const before = remainingAfter(
                  terms.map((t) => ({ method: t.method, amount: Number(t.amount) })),
                  hasAdvance ? [{ method: advance!.method, amount: advAmount }] : [],
                  soFar,
                );
                const after = remainingAfter(
                  terms.map((t) => ({ method: t.method, amount: Number(t.amount) })),
                  hasAdvance ? [{ method: advance!.method, amount: advAmount }] : [],
                  [...soFar, p],
                );
                obj.remainingBefore = JSON.stringify(before);
                obj.remainingAfter = JSON.stringify(after);
                soFar.push({ method: p.method, amount: Number(p.amount) });
              }
              return obj;
            });
          })(),
        },
      },
    });

    for (const [typeRaw, grams] of Object.entries(itemNet)) {
      const type = typeRaw as SilverType;
      if (grams > 0) {
        markStock(affectedStocks, branchId, type);
        await moveSilver(tx, {
          branchId,
          type,
          deltaGrams: grams,
          reason: 'SUPPLIER_INVOICE_IN',
          docId: created.id,
          userId: req.user!.id,
          note: `فاتورة مورد #${created.id} — ${supplier.name}`,
        });
      }
    }

    for (const [typeRaw, grams] of silverOut.entries()) {
      const type = typeRaw as SilverType;
      if (grams > 0) {
        markStock(affectedStocks, branchId, type);
        await moveSilver(tx, {
          branchId,
          type,
          deltaGrams: -grams,
          reason: 'SUPPLIER_PAYMENT_OUT',
          docId: created.id,
          userId: req.user!.id,
          note: `دفعة فضة لمورد (${supplier.name}) — فاتورة #${created.id}`,
        });
      }
    }
    void itemNet;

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
    for (const p of payments) {
      const already = invoice.payments
        .filter((x) => x.method === p.method && !x.isAdvance)
        .reduce((a, x) => a + x.amount.toNumber(), 0);
      const pending = payments
        .filter((x) => x.method === p.method && x !== p)
        .reduce((a, x) => a + Number(x.amount), 0);
      const next = round2(already + pending + Number(p.amount));
      const share = termAmounts.get(p.method);
      if (share === undefined) throw new AppError(400, `طريقة ${p.method} غير منصوص عليها في التقسيم`);
      const afterAdvance = round2((share ?? 0) - advanceOf(p.method));
      if (next > afterAdvance) {
        throw new AppError(400, `الدفعة تتجاوز المتبقي لطريقة ${p.method} — المتبقي ${round2(afterAdvance - already - pending)}`);
      }
    }

    await tx.supplierInvoicePayment.createMany({
      data: payments.map((p) => {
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
          [p.method]: round2(Math.max(0, (before[p.method] ?? 0) - Number(p.amount))),
        };
        soFar.push({ method: p.method, amount: Number(p.amount) });
        return {
          invoiceId,
          method: p.method,
          amount: p.amount,
          ...(p.silverType ? { silverType: p.silverType as SilverType } : {}),
          ...(p.usdRate != null ? { usdRate: p.usdRate } : {}),
          ...(p.silverPricePerGram != null ? { silverPricePerGram: p.silverPricePerGram } : {}),
          egpValue: egpValueOf(p),
          remainingBefore: JSON.stringify(before),
          remainingAfter: JSON.stringify(after),
          note: p.note ?? null,
        };
      }),
    });

    for (const p of payments) {
      if (p.method === 'SILVER' && p.silverType) {
        markStock(affectedStocks, invoice.branch.id, p.silverType);
        await moveSilver(tx, {
          branchId: invoice.branch.id,
          type: p.silverType as SilverType,
          deltaGrams: -Number(p.amount),
          reason: 'SUPPLIER_PAYMENT_OUT',
          docId: invoiceId,
          userId: req.user!.id,
          note: `دفعة فضة لمورد (${invoice.supplier.name}) — فاتورة #${invoiceId}`,
        });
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

    for (const m of movements) {
      // عكس عكسيًا: ما أضافته الفاتورة يُخصم، وما سددته الفضة يُعاد
      markStock(affectedStocks, m.branchId, m.type);
      await moveSilver(tx, {
        branchId: m.branchId,
        type: m.type,
        deltaGrams: -m.deltaGrams.toNumber(),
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