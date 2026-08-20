import { z } from 'zod';

export const expenseCategorySchema = z.enum(
  ['RENT', 'ELECTRICITY', 'WATER', 'CLEANING', 'POLISHING', 'DAILY', 'OTHER'],
  { errorMap: () => ({ message: 'اختر نوع المصروف' }) },
);
export type ExpenseCategory = z.infer<typeof expenseCategorySchema>;

export const createExpenseSchema = z.object({
  category: expenseCategorySchema,
  amount: z.number().positive('مبلغ المصروف مطلوب'),
  note: z.string().max(255).optional().nullable(),
});

export const listExpensesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;