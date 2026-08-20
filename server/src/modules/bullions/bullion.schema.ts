import { z } from 'zod';

export const bullionItemSchema = z.object({
  manufacturer: z.string().trim().min(1, 'اسم الشركة المصنعة مطلوب').max(100),
  weightPerBullion: z.number().positive('وزن السبيكة الواحدة مطلوب'),
  count: z.number().int().min(1, 'العدد مطلوب'),
});

export const addBullionsSchema = z.object({
  items: z.array(bullionItemSchema).min(1, 'أضف نوع سبيكة واحداً على الأقل'),
});

export const bullionTransferItemSchema = bullionItemSchema.extend({
  id: z.number().int().positive().optional(),
});

export const transferBullionsSchema = z.object({
  toBranchId: z.number().int().positive(),
  items: z.array(bullionTransferItemSchema).min(1, 'أضف نوع سبيكة واحداً على الأقل'),
});

export type AddBullionsInput = z.infer<typeof addBullionsSchema>;
export type TransferBullionsInput = z.infer<typeof transferBullionsSchema>;