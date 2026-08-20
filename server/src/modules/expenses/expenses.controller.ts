import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { emitToBranch } from '../../lib/socket.js';
import { createdAtRange } from '../../lib/dateRange.js';
import type { CreateExpenseInput } from './expenses.schema.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function serializeExpense(e: {
  id: number;
  category: string;
  amount: Prisma.Decimal;
  note: string | null;
  createdAt: Date;
  userId: number;
  user?: { id: number; name: string } | null;
}) {
  return {
    id: e.id,
    userId: e.userId,
    user: e.user ?? null,
    category: e.category,
    amount: e.amount.toNumber(),
    note: e.note,
    createdAt: e.createdAt,
  };
}

export async function createExpense(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const { category, amount, note } = req.body as CreateExpenseInput;

  const branch = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!branch) throw new AppError(404, 'الفرع غير موجود');

  const expense = await prisma.expense.create({
    data: {
      branchId,
      userId: req.user!.id,
      category,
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
  const where = { branchId, ...createdAtRange(from, to) };

  const [total, items] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.findMany({
      where,
      orderBy: { createdAt: 'desc' },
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

// حذف مصروف أُضيف بالخطأ — يُزال نهائياً فلا يخصم من المبيعات
export async function deleteExpense(req: Request, res: Response): Promise<void> {
  const branchId = Number(req.params.id);
  const expenseId = Number(req.params.expenseId);

  const expense = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!expense || expense.branchId !== branchId) throw new AppError(404, 'المصروف غير موجود');

  await prisma.expense.delete({ where: { id: expenseId } });

  emitToBranch(branchId, 'expense:deleted', { id: expenseId });

  res.json({ ok: true });
}