import type { Request, Response } from 'express';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { getIo } from '../../lib/socket.js';

export function serializeSupplier(s: {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  branchId: number;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: s.id,
    name: s.name,
    phone: s.phone,
    address: s.address,
    branchId: s.branchId,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

export async function listSuppliers(req: Request, res: Response): Promise<void> {
  const { branchId } = req.query as { branchId?: string };
  const where = branchId ? { branchId: Number(branchId) } : {};

  const suppliers = await prisma.supplier.findMany({
    where,
    orderBy: { id: 'asc' },
    include: {
      invoices: {
        select: {
          id: true,
          terms: { select: { method: true, amount: true } },
          payments: { select: { method: true, amount: true } },
          advances: { select: { method: true, amount: true } },
        },
      },
    },
  });

  const items = suppliers.map((s) => {
    const base = serializeSupplier(s);
    const balanceByMethod: Record<string, number> = {};
    let invoiceCount = 0;
    let totalBalance = 0;

    for (const inv of s.invoices) {
      invoiceCount += 1;
      for (const t of inv.terms) {
        const advance = inv.advances
          .filter((a) => a.method === t.method)
          .reduce((a2, x) => a2 + x.amount.toNumber(), 0);
        const paid = inv.payments
          .filter((p) => p.method === t.method)
          .reduce((a2, p) => a2 + p.amount.toNumber(), 0);
        const rem = Math.max(0, t.amount.toNumber() - advance - paid);
        if (rem > 0.009) {
          balanceByMethod[t.method] = Math.round(((balanceByMethod[t.method] ?? 0) + rem) * 100) / 100;
          totalBalance += rem;
        }
      }
    }

    const remainingByMethod = {
      EGP: balanceByMethod.EGP ?? 0,
      USD: balanceByMethod.USD ?? 0,
      SILVER: balanceByMethod.SILVER ?? 0,
    } as const;

    return {
      ...base,
      invoiceCount,
      hasInvoices: invoiceCount > 0,
      balance: Math.round(totalBalance * 100) / 100,
      remainingByMethod,
    };
  });

  res.json({ items });
}

export async function createSupplier(req: Request, res: Response): Promise<void> {
  const { name, phone, address, branchId } = req.body;

  if (!branchId) throw new AppError(400, 'معرف الفرع مطلوب');
  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  const existingPhone = phone
    ? await prisma.supplier.findUnique({ where: { phone } })
    : null;
  if (existingPhone) throw new AppError(409, 'رقم هاتف المورد مسجل بالفعل');

  const supplier = await prisma.supplier.create({
    data: { name, phone: phone ?? null, address: address ?? null, branchId },
  });

  getIo().emit('suppliers:updated', {});
  res.status(201).json({ supplier: serializeSupplier(supplier) });
}

export async function getSupplier(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const supplier = await prisma.supplier.findUnique({ where: { id } });
  if (!supplier) throw new AppError(404, 'المورد غير موجود');
  res.json({ supplier: serializeSupplier(supplier) });
}

export async function updateSupplier(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  const { name, phone, address, branchId } = req.body;

  const existing = await prisma.supplier.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'المورد غير موجود');

  if (phone && phone !== existing.phone) {
    const taken = await prisma.supplier.findUnique({ where: { phone } });
    if (taken) throw new AppError(409, 'رقم الهاتف مسجل بالفعل');
  }

  if (branchId) {
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new AppError(404, 'الفرع غير موجود');
  }

  const supplier = await prisma.supplier.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(address !== undefined ? { address: address ?? null } : {}),
      ...(branchId !== undefined ? { branchId } : {}),
    },
  });

  getIo().emit('suppliers:updated', {});
  res.json({ supplier: serializeSupplier(supplier) });
}

// حذف نهائي — لا يوجد حذف ناعم؛ قيود FK تحافظ على سلامة البيانات
export async function deleteSupplier(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);

  const supplier = await prisma.supplier.findUnique({ where: { id } });
  if (!supplier) throw new AppError(404, 'المورد غير موجود');

  try {
    await prisma.supplier.delete({ where: { id } });
  } catch {
    throw new AppError(400, 'لا يمكن حذف المورد لارتباطه ببيانات أخرى');
  }

  getIo().emit('suppliers:updated', {});
  res.json({ message: 'تم حذف المورد' });
}