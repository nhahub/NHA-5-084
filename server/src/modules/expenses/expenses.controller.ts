import type { Request, Response } from 'express';
import { Prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToBranch } from '../../lib/socket.js';
import { rangeOf } from '../../lib/dateRange.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function serializeExpense(e: {
  id: number;
  type: string;
  amount: Prisma.Decimal;
  note: string | null;
  occurredAt: Date;
  userId?: number | null;
  user?: { id: number; name: string } | null;
  goalName?: string | null;
  goalPaymentId?: number | null;
}) {
  return {
    id: e.id,
    category: e.type,
    userId: e.userId ?? null,
    user: e.user ?? null,
    amount: e.amount.toNumber(),
    note: e.note,
    goalName: e.goalName ?? null,
    goalPaymentId: e.goalPaymentId ?? null,
    createdAt: e.occurredAt,
  };
}

export async function createExpense(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { category, amount, note } = req.body;

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  const expense = await prisma.expense.create({
    data: {
      branchId,
      userId: req.user?.id ?? null,
      type: category,
      amount: new Prisma.Decimal(round2(amount)),
      note: note ?? null,
    },
    include: { user: { select: { id: true, name: true } } },
  });

  emitToBranch(branchId, 'expense:created', { expense: serializeExpense(expense) });

  res.status(201).json({ expense: serializeExpense(expense) });
}

export async function listExpenses(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const skip = (page - 1) * limit;
  const from = req.query.from as string | undefined;
  const to = req.query.to as string | undefined;
  const category = req.query.category as string | undefined;

  const occurredAt = rangeOf(from, to);
  const where: Prisma.ExpenseWhereInput = {
    branchId,
    ...(Object.keys(occurredAt).length ? { occurredAt } : {}),
    ...(category ? { type: category as Prisma.EnumExpenseTypeFilter['equals'] } : {}),
  };

  const [total, items] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.findMany({
      where,
      orderBy: { occurredAt: 'desc' },
      skip,
      take: limit,
      include: { user: { select: { id: true, name: true } } },
    }),
  ]);

  res.json({
    items: items.map(serializeExpense),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

export async function deleteExpense(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const expenseId = Number(req.params.expenseId);

  const expense = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!expense || expense.branchId !== branchId) throw new AppError(404, 'المصروف غير موجود');

  if (expense.goalPaymentId) {
    throw new AppError(400, 'لا يمكن حذف مصروف مرتبط بدفعة هدف — احذف الدفعة من صفحة الهدف');
  }

  await prisma.expense.delete({ where: { id: expenseId } });

  emitToBranch(branchId, 'expense:deleted', { id: expenseId });

  res.json({ message: 'تم حذف المصروف' });
}