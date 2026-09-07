import { z } from 'zod';
import { ExpenseType } from '../../lib/prisma.js';

// الواجهة ترسل category — نستقبلها ونتحقق منها
export const createExpenseSchema = z.object({
  category: z.nativeEnum(ExpenseType),
  amount: z.number().positive('المبلغ يجب أن يكون موجباً'),
  note: z.string().max(255).nullish(),
}) as z.ZodType<{ category: ExpenseType; amount: number; note?: string | null }>;

export const listExpensesSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z.string().optional(),
  to: z.string().optional(),
  category: z.nativeEnum(ExpenseType).optional(),
});

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const paramExpenseIdSchema = z.object({
  id: z.coerce.number().int().positive(),
  expenseId: z.coerce.number().int().positive(),
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;