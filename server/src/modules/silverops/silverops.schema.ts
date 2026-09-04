import { z } from 'zod';

export const transferSchema = z.object({
  toBranchId: z.number().int().positive(),
  lines: z
    .array(
      z.object({
        type: z.enum(['MEN', 'WOMEN', 'SCRAP', 'BULLION']),
        grams: z.number().positive('الوزن مطلوب'),
      }),
    )
    .min(1, 'أضف سطر تحويل واحد على الأقل'),
  note: z.string().max(255).optional(),
});

export const conversionSchema = z.object({
  gramsIn: z.number().positive('وزن الكسر مطلوب'),
  toType: z.enum(['MEN', 'WOMEN', 'BULLION']),
  pricePerGramTarget: z.number().positive('سعر جرام التحويل مطلوب'),
  note: z.string().max(255).optional(),
});

export const manualAdjustSchema = z.object({
  type: z.enum(['MEN', 'WOMEN', 'SCRAP', 'BULLION']),
  deltaGrams: z.number().refine((v) => v !== 0, 'القيمة لا يمكن أن تكون صفرًا'),
  pricePerGram: z.number().positive().optional(),
  note: z.string().max(255).optional(),
});

export const movementsListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  type: z.enum(['MEN', 'WOMEN', 'SCRAP', 'BULLION']).optional(),
  reason: z
    .enum([
      'SALE', 'SALE_RETURN', 'SCRAP_IN', 'DELIVERY_OUT',
      'SUPPLIER_INVOICE_IN', 'SUPPLIER_PAYMENT_OUT',
      'TRANSFER_IN', 'TRANSFER_OUT', 'CONVERSION_IN', 'CONVERSION_OUT', 'MANUAL',
    ])
    .optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type TransferInput = z.infer<typeof transferSchema>;
export type ConversionInput = z.infer<typeof conversionSchema>;
export type ManualAdjustInput = z.infer<typeof manualAdjustSchema>;