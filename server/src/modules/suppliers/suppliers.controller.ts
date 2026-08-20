import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToBranch, getIo } from '../../lib/socket.js';
import { computeAvgSilverPrice } from '../../lib/silverAvg.js';
import { toSilverJson } from '../silver/silver.controller.js';
import type { AddPaymentInput, CreateInvoiceInput, CreateSupplierInput, UpdateSupplierInput } from './suppliers.schema.js';

export function round2(n: number): number {
  return Math.round((n + Math.abs(n) * 1e-12) * 100) / 100;
}

export function round3(n: number): number {
  return Math.round((n + Math.abs(n) * 1e-12) * 1000) / 1000;
}

const COLUMN_TO_TYPE: Record<'menGrams' | 'womenGrams' | 'kasrGrams', 'MEN' | 'WOMEN' | 'KASR'> = {
  menGrams: 'MEN',
  womenGrams: 'WOMEN',
  kasrGrams: 'KASR',
};

function slugToColumn(slug: string): 'menGrams' | 'womenGrams' | 'kasrGrams' {
  if (slug === 'women') return 'womenGrams';
  if (slug === 'not-specific') return 'kasrGrams';
  return 'menGrams';
}

function serializePayment(p: {
  id: number;
  method: string;
  amount: Prisma.Decimal;
  silverType: string | null;
  usdRate: Prisma.Decimal | null;
  silverPricePerGram: Prisma.Decimal | null;
  egpValue: Prisma.Decimal;
  note: string | null;
  createdAt: Date;
  userId: number;
  user?: { id: number; name: string } | null;
}) {
  return {
    id: p.id,
    method: p.method,
    amount: p.amount.toNumber(),
    silverType: p.silverType,
    usdRate: p.usdRate?.toNumber() ?? null,
    silverPricePerGram: p.silverPricePerGram?.toNumber() ?? null,
    egpValue: p.egpValue.toNumber(),
    note: p.note,
    createdAt: p.createdAt,
    user: p.user ?? null,
  };
}

function serializeTerm(t: {
  id: number;
  method: string;
  amount: Prisma.Decimal;
  usdRate: Prisma.Decimal | null;
  silverType: string | null;
  silverPricePerGram: Prisma.Decimal | null;
}) {
  return {
    id: t.id,
    method: t.method,
    amount: t.amount.toNumber(),
    usdRate: t.usdRate?.toNumber() ?? null,
    silverType: t.silverType,
    silverPricePerGram: t.silverPricePerGram?.toNumber() ?? null,
  };
}

// المتبقي بالوحدة الأصلية لكل طريقة دفع + إجمالي المتبقي بالجنيه.
// سعر الفاتورة الإجمالي غير مُسجَّل (متغير وغير ثابت) — المستحق = المتبقي المدخل في طرق السداد
// (بوحدته الأصلية)، والفاتورة مسددة بالكامل عند سداد كل طريقة. بدون تقسيم → المتبقي = الإجمالي − المدفوع.
function invoiceRemaining(inv: {
  total: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  advanceAmount?: Prisma.Decimal;
  terms?: Array<{ method: string; amount: Prisma.Decimal }>;
  payments?: Array<{ method: string; amount: Prisma.Decimal }>;
}): {
  remainingAmount: number;
  remainingByMethod: Record<string, number>;
  fullyPaid: boolean;
  paidVsTotal: number;
} {
  const total = inv.total.toNumber();
  const paid = inv.paidAmount.toNumber();
  const paidVsTotal = round2(paid - total);
  const remainingByMethod: Record<string, number> = {};
  const terms = inv.terms ?? [];
  if (terms.length > 0) {
    let allPaid = true;
    for (const t of terms) {
      const paidByMethod = (inv.payments ?? [])
        .filter((p) => p.method === t.method)
        .reduce((a, p) => a + p.amount.toNumber(), 0);
      const rem = round2(Math.max(0, t.amount.toNumber() - paidByMethod));
      remainingByMethod[t.method] = rem;
      if (rem > 0) allPaid = false;
    }
    const fullyPaid = allPaid;
    // بالجنيه: فقط نصيب طرق الدفع بالجنيه (الدولار/الفضة بدون سعر لا تُحول وقت الفاتورة)
    return {
      remainingAmount: fullyPaid ? 0 : round2(remainingByMethod.EGP ?? 0),
      remainingByMethod,
      fullyPaid,
      paidVsTotal: 0,
    };
  }
  const remainingAmount = round2(Math.max(0, total - paid));
  return {
    remainingAmount,
    remainingByMethod: remainingAmount > 0 ? { EGP: remainingAmount } : {},
    fullyPaid: remainingAmount <= 0,
    paidVsTotal,
  };
}

function serializeInvoice(inv: {
  id: number;
  supplierId: number;
  branchId: number;
  userId: number;
  total: Prisma.Decimal;
  advanceAmount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  note: string | null;
  createdAt: Date;
  branch?: { id: number; name: string } | null;
  user?: { id: number; name: string } | null;
  items?: Array<{
    id: number;
    systemTypeId: number;
    weightGrams: Prisma.Decimal;
    pricePerGram: Prisma.Decimal;
    price: Prisma.Decimal;
    systemType?: { id: number; name: string; slug: string } | null;
  }>;
  payments?: Array<Parameters<typeof serializePayment>[0]>;
  terms?: Array<Parameters<typeof serializeTerm>[0]>;
}) {
  const total = inv.total.toNumber();
  const paidAmount = inv.paidAmount.toNumber();
  const { remainingAmount, remainingByMethod, fullyPaid, paidVsTotal } = invoiceRemaining(inv);
  return {
    id: inv.id,
    supplierId: inv.supplierId,
    branchId: inv.branchId,
    branch: inv.branch ?? null,
    userId: inv.userId,
    user: inv.user ?? null,
    total,
    advanceAmount: inv.advanceAmount.toNumber(),
    paidAmount,
    paidVsTotal,
    remainingAmount,
    remainingByMethod,
    fullyPaid,
    note: inv.note,
    createdAt: inv.createdAt,
    items: (inv.items ?? []).map((i) => ({
      id: i.id,
      systemTypeId: i.systemTypeId,
      systemType: i.systemType ?? null,
      weightGrams: i.weightGrams.toNumber(),
      pricePerGram: i.pricePerGram.toNumber(),
      price: i.price.toNumber(),
    })),
    terms: (inv.terms ?? []).map(serializeTerm),
    payments: (inv.payments ?? []).map(serializePayment),
  };
}

export function serializeSupplier(s: {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  createdAt: Date;
  updatedAt: Date;
  invoices?: Array<{
    total: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
    terms?: Array<{ method: string; amount: Prisma.Decimal }>;
    payments?: Array<{ method: string; amount: Prisma.Decimal }>;
  }>;
}) {
  const remainingByMethod: Record<string, number> = {};
  let balance = 0;
  for (const inv of s.invoices ?? []) {
    const rem = invoiceRemaining(inv);
    if (rem.fullyPaid) continue;
    balance = round2(balance + rem.remainingAmount);
    for (const [method, r] of Object.entries(rem.remainingByMethod)) {
      if (r > 0) remainingByMethod[method] = round2((remainingByMethod[method] ?? 0) + r);
    }
  }
  return {
    id: s.id,
    name: s.name,
    phone: s.phone,
    address: s.address,
    invoiceCount: s.invoices?.length ?? 0,
    balance,
    remainingByMethod,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

export async function listSuppliers(_req: Request, res: Response): Promise<void> {
  const suppliers = await prisma.supplier.findMany({
    where: { isActive: true },
    orderBy: { id: 'asc' },
    include: {
      invoices: {
        select: {
          total: true,
          paidAmount: true,
          terms: true,
          payments: true,
        },
      },
    },
  });
  res.json({ items: suppliers.map(serializeSupplier) });
}

export async function createSupplier(req: Request, res: Response): Promise<void> {
  const { name, phone, address } = req.body as CreateSupplierInput;
  const supplier = await prisma.supplier.create({
    data: { name, phone: phone ?? null, address: address ?? null },
  });
  getIo().emit('suppliers:updated', {});
  res.status(201).json({ supplier: serializeSupplier(supplier) });
}

export async function updateSupplier(req: Request, res: Response): Promise<void> {
  const supplierId = Number(req.params.id);
  const data = req.body as UpdateSupplierInput;
  const existing = await prisma.supplier.findUnique({ where: { id: supplierId } });
  if (!existing) throw new AppError(404, 'المورد غير موجود');

  const supplier = await prisma.supplier.update({
    where: { id: supplierId },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.phone !== undefined ? { phone: data.phone ?? null } : {}),
      ...(data.address !== undefined ? { address: data.address ?? null } : {}),
    },
  });
  getIo().emit('suppliers:updated', {});
  res.json({ supplier: serializeSupplier(supplier) });
}

export async function deleteSupplier(req: Request, res: Response): Promise<void> {
  const supplierId = Number(req.params.id);
  const supplier = await prisma.supplier.findUnique({
    where: { id: supplierId },
    include: { _count: { select: { invoices: true } } },
  });
  if (!supplier) throw new AppError(404, 'المورد غير موجود');
  if (!supplier.isActive) throw new AppError(400, 'المورد محذوف بالفعل');

  // له فواتير → حذف ناعم (إخفاء) للحفاظ على التاريخ المالي
  if (supplier._count.invoices > 0) {
    await prisma.supplier.update({
      where: { id: supplierId },
      data: { isActive: false },
    });
    getIo().emit('suppliers:updated', {});
    res.json({ ok: true, soft: true });
    return;
  }

  await prisma.supplier.delete({ where: { id: supplierId } });
  getIo().emit('suppliers:updated', {});
  res.json({ ok: true, soft: false });
}

function computePayments(
  payments: NonNullable<CreateInvoiceInput['payments']>,
): {
  payments: Array<{
    method: 'EGP' | 'USD' | 'SILVER';
    amount: number;
    silverType: 'MEN' | 'WOMEN' | 'KASR' | null;
    usdRate: number | null;
    silverPricePerGram: number | null;
    egpValue: number;
    note: string | null;
  }>;
  totalPaid: number;
} {
  const items = payments.map((p) => {
    const amount = p.amount;
    let egpValue: number;
    if (p.method === 'USD') egpValue = round2(amount * (p.usdRate ?? 0));
    else if (p.method === 'SILVER') egpValue = round2(amount * (p.silverPricePerGram ?? 0));
    else egpValue = round2(amount);
    return {
      method: p.method,
      amount,
      silverType: p.method === 'SILVER' ? p.silverType ?? 'KASR' : null,
      usdRate: p.method === 'USD' ? p.usdRate ?? null : null,
      silverPricePerGram: p.method === 'SILVER' ? p.silverPricePerGram ?? null : null,
      egpValue,
      note: p.note ?? null,
    };
  });
  return { payments: items, totalPaid: round2(items.reduce((acc, p) => acc + p.egpValue, 0)) };
}

// وزن الفضة المدفوع لكل نوع (كسر/رجالي/حريمي) — يُخصم من رصيد النوع المختار
function silverPaymentByType(
  payments: Array<{ method: string; amount: number; silverType: string | null }>,
): Record<'MEN' | 'WOMEN' | 'KASR', number> {
  const out: Record<'MEN' | 'WOMEN' | 'KASR', number> = { MEN: 0, WOMEN: 0, KASR: 0 };
  for (const p of payments) {
    if (p.method !== 'SILVER') continue;
    const t = p.silverType === 'MEN' ? 'MEN' : p.silverType === 'WOMEN' ? 'WOMEN' : 'KASR';
    out[t] = round3(out[t] + p.amount);
  }
  return out;
}

// متوسط سعر شراء الجرام حسب النوع للفرع:
// رجالي/حريمي = مجموع أسعار فواتير الموردين + مشتريات إضافة الأرصدة ÷ مجموع الأوزان (لهذا النوع في الفرع)
// كسر = مجموع مشتريات الكسر + إضافات الأرصدة ÷ مجموع الأوزان بعد التحييف
export async function computeAvgCostByType(
  branchId: number,
  type: 'MEN' | 'WOMEN' | 'KASR',
): Promise<number> {
  const purchaseAgg = await prisma.silverPurchase.aggregate({
    where: { branchId, type },
    _sum: { price: true, weightGrams: true },
  });
  if (type === 'KASR') {
    const agg = await prisma.scrapPurchaseItem.aggregate({
      where: { purchase: { branchId } },
      _sum: { price: true, refinedWeightGrams: true },
    });
    const sumPrice = (agg._sum.price?.toNumber() ?? 0) + (purchaseAgg._sum.price?.toNumber() ?? 0);
    const sumWeight =
      (agg._sum.refinedWeightGrams?.toNumber() ?? 0) + (purchaseAgg._sum.weightGrams?.toNumber() ?? 0);
    return sumWeight > 0 ? sumPrice / sumWeight : 0;
  }
  const agg = await prisma.supplierInvoiceItem.aggregate({
    where: { invoice: { branchId }, systemType: { slug: type === 'MEN' ? 'men' : 'women' } },
    _sum: { price: true, weightGrams: true },
  });
  const sumPrice = (agg._sum.price?.toNumber() ?? 0) + (purchaseAgg._sum.price?.toNumber() ?? 0);
  const sumWeight = (agg._sum.weightGrams?.toNumber() ?? 0) + (purchaseAgg._sum.weightGrams?.toNumber() ?? 0);
  return sumWeight > 0 ? sumPrice / sumWeight : 0;
}

export async function createInvoice(req: Request, res: Response): Promise<void> {
  const supplierId = Number(req.params.id);
  const { branchId, items, payments, terms, note, advance } = req.body as CreateInvoiceInput;

  const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier || !supplier.isActive) throw new AppError(404, 'المورد غير موجود');
  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  const typeIds = [...new Set(items.map((i) => i.systemTypeId))];
  const types = await prisma.systemType.findMany({ where: { id: { in: typeIds } } });
  const typeMap = new Map(types.map((t) => [t.id, t]));

  const colDelta: Record<'menGrams' | 'womenGrams' | 'kasrGrams', number> = { menGrams: 0, womenGrams: 0, kasrGrams: 0 };
  const logs: Array<{ type: 'MEN' | 'WOMEN' | 'KASR'; delta: number; note: string }> = [];
  const invoiceItems = items.map((it) => {
    const st = typeMap.get(it.systemTypeId);
    if (!st) throw new AppError(400, 'نوع الفضة غير موجود');
    const col = slugToColumn(st.slug);
    const weight = round3(it.weightGrams);
    const ppg = round2(it.pricePerGram ?? 0);
    colDelta[col] = round3(colDelta[col] + weight);
    logs.push({ type: COLUMN_TO_TYPE[col], delta: weight, note: `فاتورة مورد: ${supplier.name}` });
    return {
      systemTypeId: it.systemTypeId,
      weightGrams: weight,
      pricePerGram: ppg,
      price: round2(weight * ppg),
    };
  });

  // سعر الفاتورة الإجمالي غير مُسجَّل — المتبقي يُحدد فقط من طرق السداد (terms)
  const total = 0;
  const computed = computePayments(payments);

  // المقدم يُسجَّل كدفعة فورية (جنيه/دولار/فضة) تُخصم من المتبقي بطريقة السداد المختارة
  const advancePayment =
    advance && Number(advance.amount) > 0 ? computePayments([advance]).payments[0] : null;
  const allPayments = advancePayment ? [{ ...advancePayment, note: 'مقدم' }, ...computed.payments] : computed.payments;
  const totalPaid = round2(computed.totalPaid + (advancePayment?.egpValue ?? 0));

  // طرق السداد: طرق فريدة + الدفعات المبدئية لا تتجاوز نصيب كل طريقة
  const termMethods = new Set<string>();
  for (const t of terms) {
    if (termMethods.has(t.method)) throw new AppError(400, 'طريقة الدفع مكررة في تقسيم الفاتورة');
    termMethods.add(t.method);
  }
  const paidByMethod: Record<string, number> = {};
  for (const p of allPayments) paidByMethod[p.method] = round2((paidByMethod[p.method] ?? 0) + p.amount);
  for (const [method, paid] of Object.entries(paidByMethod)) {
    const term = terms.find((t) => t.method === method);
    if (!term) throw new AppError(400, `طريقة الدفع ${method} غير منصوص عليها في تقسيم الفاتورة`);
    if (paid > term.amount) throw new AppError(400, `المدفوع يتجاوز المتبقي لهذه الطريقة — المتبقي ${term.amount}`);
  }
  // خصم الدفعات المبدئية بالفضة حسب النوع المختار (كسر/رجالي/حريمي)
  const silverByType = silverPaymentByType(allPayments);
  colDelta.menGrams = round3(colDelta.menGrams - silverByType.MEN);
  colDelta.womenGrams = round3(colDelta.womenGrams - silverByType.WOMEN);
  colDelta.kasrGrams = round3(colDelta.kasrGrams - silverByType.KASR);

  const invoice = await prisma.$transaction(async (tx) => {
    const inv = await tx.supplierInvoice.create({
      data: {
        supplierId,
        branchId,
        userId: req.user!.id,
        total,
        advanceAmount: advancePayment?.egpValue ?? 0,
        paidAmount: totalPaid,
        note: note ?? null,
        items: { create: invoiceItems },
        payments: {
          create: allPayments.map((p) => ({ ...p, userId: req.user!.id })),
        },
        terms: {
          create: terms.map((t) => ({
            method: t.method,
            amount: t.amount,
            usdRate: null,
            silverType: null,
            silverPricePerGram: null,
          })),
        },
      },
      include: {
        branch: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        items: { include: { systemType: true } },
        payments: { include: { user: { select: { id: true, name: true } } } },
        terms: true,
      },
    });

    await tx.branchSilver.upsert({
      where: { branchId },
      create: {
        branchId,
        menGrams: new Prisma.Decimal(colDelta.menGrams),
        womenGrams: new Prisma.Decimal(colDelta.womenGrams),
        kasrGrams: new Prisma.Decimal(colDelta.kasrGrams),
        updatedBy: req.user!.id,
      },
      update: {
        // atomic increments — colDelta may be negative (silver payment)
        menGrams: { increment: colDelta.menGrams },
        womenGrams: { increment: colDelta.womenGrams },
        kasrGrams: { increment: colDelta.kasrGrams },
        updatedBy: req.user!.id,
      },
    });

    for (const log of logs) {
      await tx.silverLog.create({
        data: {
          branchId,
          type: log.type,
          deltaGrams: new Prisma.Decimal(log.delta),
          reason: 'SUPPLIER_INVOICE',
          note: log.note,
          userId: req.user!.id,
        },
      });
    }
    for (const t of ['MEN', 'WOMEN', 'KASR'] as const) {
      const grams = silverByType[t];
      if (grams <= 0) continue;
      await tx.silverLog.create({
        data: {
          branchId,
          type: t,
          deltaGrams: new Prisma.Decimal(-grams),
          reason: 'SUPPLIER_PAYMENT',
          note: 'دفعة فضة لمورد',
          userId: req.user!.id,
        },
      });
    }
    return inv;
  });

  const newSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (newSilver) {
    emitToBranch(branchId, 'silver:updated', {
      silver: toSilverJson(newSilver),
      avgSilverPrice: await computeAvgSilverPrice(branchId),
    });
  }
  getIo().emit('suppliers:updated', {});
  res.status(201).json({
    invoice: serializeInvoice(invoice),
    silver: newSilver ? toSilverJson(newSilver) : null,
  });
}

export async function listSupplierInvoices(req: Request, res: Response): Promise<void> {
  const supplierId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.supplierInvoice.count({ where: { supplierId } }),
    prisma.supplierInvoice.findMany({
      where: { supplierId },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        branch: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        items: { include: { systemType: true } },
        payments: { include: { user: { select: { id: true, name: true } } } },
        terms: true,
      },
    }),
  ]);

  res.json({
    items: items.map(serializeInvoice),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

export async function addPayment(req: Request, res: Response): Promise<void> {
  const invoiceId = Number(req.params.invoiceId);
  const { payments } = req.body as AddPaymentInput;

  const invoice = await prisma.supplierInvoice.findUnique({
    where: { id: invoiceId },
    include: { branch: { include: { silver: true } }, terms: true, payments: true },
  });
  if (!invoice) throw new AppError(404, 'الفاتورة غير موجودة');

  const computed = computePayments(payments);
  const newPaid = round2(invoice.paidAmount.toNumber() + computed.totalPaid);
  const total = invoice.total.toNumber();

  // إذا كان للفاتورة تقسيم دفعات → الدفع مقيد بنصيب كل طريقة (المتبقي بالوحدة الأصلية)
  if (invoice.terms.length > 0) {
    const remainingByMethod: Record<string, number> = {};
    for (const t of invoice.terms) {
      const paidByMethod = invoice.payments
        .filter((p) => p.method === t.method)
        .reduce((a, p) => a + p.amount.toNumber(), 0);
      remainingByMethod[t.method] = round2(Math.max(0, t.amount.toNumber() - paidByMethod));
    }
    const usedByMethod: Record<string, number> = {};
    for (const p of computed.payments) {
      if (remainingByMethod[p.method] === undefined) {
        throw new AppError(400, `طريقة الدفع ${p.method} غير منصوص عليها في تقسيم الفاتورة`);
      }
      const pending = usedByMethod[p.method] ?? 0;
      const remaining = round2(remainingByMethod[p.method] - pending);
      if (p.amount > remaining) {
        throw new AppError(400, `الدفعة تتجاوز المتبقي لهذه الطريقة — المتبقي ${remaining}`);
      }
      usedByMethod[p.method] = round2(pending + p.amount);
    }
  } else if (newPaid > total) {
    throw new AppError(400, `المبلغ المدفوع يتجاوز إجمالي الفاتورة — المتبقي ${round2(total - invoice.paidAmount.toNumber())}`);
  }

  // خصم الدفعة بالفضة حسب النوع المختار (كسر/رجالي/حريمي) من رصيد الفرع
  const silverByType = silverPaymentByType(computed.payments);
  const silverTotal = round3(silverByType.MEN + silverByType.WOMEN + silverByType.KASR);
  const branchId = invoice.branchId;

  await prisma.$transaction(async (tx) => {
    await tx.supplierPayment.createMany({
      data: computed.payments.map((p) => ({ ...p, invoiceId, userId: req.user!.id })),
    });
    await tx.supplierInvoice.update({
      where: { id: invoiceId },
      data: { paidAmount: new Prisma.Decimal(newPaid) },
    });
    if (silverTotal > 0 && invoice.branch?.silver) {
      const colMap: Record<'MEN' | 'WOMEN' | 'KASR', 'menGrams' | 'womenGrams' | 'kasrGrams'> = {
        MEN: 'menGrams',
        WOMEN: 'womenGrams',
        KASR: 'kasrGrams',
      };
      const logs: Array<{ type: 'MEN' | 'WOMEN' | 'KASR'; deltaGrams: number }> = [];
      for (const t of ['MEN', 'WOMEN', 'KASR'] as const) {
        const grams = silverByType[t];
        if (grams <= 0) continue;
        // guarded atomic decrement — enforces the balance invariant so
        // concurrent silver payments cannot oversell the branch stock
        const guarded = await tx.branchSilver.updateMany({
          where: { branchId, [colMap[t]]: { gte: grams } },
          data: { [colMap[t]]: { decrement: grams }, updatedBy: req.user!.id },
        });
        if (guarded.count !== 1) {
          throw new AppError(400, `رصيد الفضة (${t}) غير كافٍ لسداد الدفعة`);
        }
        logs.push({ type: t, deltaGrams: -grams });
      }
      for (const lg of logs) {
        await tx.silverLog.create({
          data: {
            branchId,
            type: lg.type,
            deltaGrams: new Prisma.Decimal(lg.deltaGrams),
            reason: 'SUPPLIER_PAYMENT',
            note: 'دفعة فضة لمورد',
            userId: req.user!.id,
          },
        });
      }
    }
  });

  const updated = await prisma.supplierInvoice.findUnique({
    where: { id: invoiceId },
    include: {
      branch: { select: { id: true, name: true } },
      user: { select: { id: true, name: true } },
      items: { include: { systemType: true } },
      payments: { include: { user: { select: { id: true, name: true } } } },
      terms: true,
    },
  });
  const newSilver = await prisma.branchSilver.findUnique({ where: { branchId } });
  if (newSilver) {
    emitToBranch(branchId, 'silver:updated', {
      silver: toSilverJson(newSilver),
      avgSilverPrice: await computeAvgSilverPrice(branchId),
    });
  }
  getIo().emit('suppliers:updated', {});
  res.json({
    invoice: serializeInvoice(updated!),
    silver: newSilver ? toSilverJson(newSilver) : null,
  });
}
