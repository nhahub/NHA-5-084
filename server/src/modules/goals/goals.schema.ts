import { z } from 'zod';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'التاريخ بصيغة YYYY-MM-DD');

export const createGoalSchema = z
  .object({
    goalTypeId: z.coerce.number().int().positive('اختر صنف الهدف'),
    targetAmount: z.number().positive('المبلغ يجب أن يكون أكبر من صفر'),
    isMonthly: z.boolean().default(false),
    dayOfMonth: z.coerce.number().int().min(1).max(31).optional().nullable(),
    deadline: dateString.optional().nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.isMonthly) {
      if (!v.dayOfMonth) {
        ctx.addIssue({ code: 'custom', path: ['dayOfMonth'], message: 'حدد يوم الدفع من كل شهر (بالتاريخ الرقمي)' });
      }
    } else if (!v.deadline) {
      ctx.addIssue({ code: 'custom', path: ['deadline'], message: 'حدد تاريخ انتهاء الهدف' });
    }
  });

export const updateGoalSchema = z
  .object({
    goalTypeId: z.coerce.number().int().positive().optional(),
    targetAmount: z.number().positive().optional(),
    isMonthly: z.boolean().optional(),
    dayOfMonth: z.coerce.number().int().min(1).max(31).optional().nullable(),
    deadline: dateString.optional().nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.isMonthly === true && v.dayOfMonth == null) {
      ctx.addIssue({ code: 'custom', path: ['dayOfMonth'], message: 'حدد يوم الدفع من كل شهر' });
    }
    if (v.isMonthly === false && v.deadline == null) {
      ctx.addIssue({ code: 'custom', path: ['deadline'], message: 'حدد تاريخ انتهاء الهدف' });
    }
  });

export const addPaymentSchema = z.object({
  amount: z.number().positive('مبلغ الدفعة يجب أن يكون أكبر من صفر'),
  note: z.string().max(255).optional().nullable(),
});

export const updatePaymentSchema = z
  .object({
    amount: z.number().positive('مبلغ الدفعة يجب أن يكون أكبر من صفر').optional(),
    note: z.string().max(255).optional().nullable(),
  })
  .refine((v) => v.amount !== undefined || v.note !== undefined, {
    message: 'أرسل المبلغ الجديد أو الملاحظة لتعديل الدفعة',
  });

export const paramGoalIdSchema = z.object({
  id: z.coerce.number().int().positive(),
  goalId: z.coerce.number().int().positive(),
});

export const paramPaymentIdSchema = z.object({
  id: z.coerce.number().int().positive(),
  goalId: z.coerce.number().int().positive(),
  paymentId: z.coerce.number().int().positive(),
});

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
export type AddPaymentInput = z.infer<typeof addPaymentSchema>;
export type UpdatePaymentInput = z.infer<typeof updatePaymentSchema>;