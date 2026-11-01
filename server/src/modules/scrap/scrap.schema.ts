import { z } from 'zod';

export const createScrapPurchaseSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().max(100).optional().nullable(),
        rawWeightGrams: z.number().positive('الوزن الخام مطلوب'),
        carat: z.number().min(100).max(999),
        /** صنف الكتالوج (اختياري — عند وروده يُحدّث أرصدة الأصناف) */
        categoryId: z.number().int().positive().optional().nullable(),
        pricePerGram: z.number().min(0),
      }),
    )
    .min(1, 'يجب إضافة عنصر واحد على الأقل'),
  payments: z
    .array(
      z.object({
        paymentMethod: z.enum(['CASH', 'CARD', 'WALLET', 'TRANSFER']),
        amount: z.number().min(0),
      }),
    )
    .min(1, 'يجب تحديد طريقة دفع للعميل'),
    total: z.number().min(0).optional(),
note: z.string().max(255).optional().nullable(),
});

export const createScrapDeliverySchema = z.object({
  sourceType: z.enum(['MEN', 'WOMEN', 'SCRAP', 'BULLION']),
  weightGrams: z.number().positive('الوزن مطلوب'),
  pricePerGram: z.number().positive('سعر الجرام مطلوب'),
  payments: z
    .array(
      z.object({
        paymentMethod: z.enum(['CASH', 'CARD', 'WALLET', 'TRANSFER']),
        amount: z.number().min(0),
      }),
    )
    .min(1, 'يجب تحديد طريقة استلام المبلغ'),
  note: z.string().max(255).optional().nullable(),
});

export const listScrapSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z.string().optional(),
  to: z.string().optional(),
});

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type CreateScrapPurchaseInput = z.infer<typeof createScrapPurchaseSchema>;
export type CreateScrapDeliveryInput = z.infer<typeof createScrapDeliverySchema>;