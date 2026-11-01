import { z } from 'zod';

export const transferSchema = z.object({
  toBranchId: z.number().int().positive(),
  lines: z
    .array(
      z.object({
        type: z.enum(['MEN', 'WOMEN', 'SCRAP']),
        grams: z.number().positive('الوزن مطلوب'),
        carat: z.number().positive().optional().nullable(),
      }),
    )
    .min(1, 'أضف سطر تحويل واحد على الأقل'),
  note: z.string().max(255).optional(),
});

export const conversionSchema = z.object({
  gramsIn: z.number().positive('وزن الكسر مطلوب'),
  toType: z.enum(['MEN', 'WOMEN']),
  carat: z.number().positive().optional().nullable(),
  pricePerGramTarget: z.number().positive('سعر جرام التحويل مطلوب'),
  note: z.string().max(255).optional(),
});

export const manualAdjustSchema = z.object({
  type: z.enum(['MEN', 'WOMEN', 'SCRAP']),
  deltaGrams: z.number().refine((v) => v !== 0, 'القيمة لا يمكن أن تكون صفرًا'),
  carat: z.number().positive().optional().nullable(),
  categoryId: z.number().int().positive().optional().nullable(),
  refinedWeightGrams: z.number().nonnegative().optional().nullable(),
  pricePerGram: z.number().positive().optional(),
  note: z.string().max(255).optional(),
});

/**
 * توزيع رصيد «بدون عيار / بدون صنف» على أسطر (صنف + عيار + وزن).
 * يُخصم مجموع الأسطر من الصندوق (carat=0, categoryId=0) ويُضاف لكل سطر
 * إلى صندوق عياره وصنفه — والباقي يظل «بدون عيار» حتى يُوزَّع كاملًا.
 */
export const distributeUnallocatedSchema = z.object({
  type: z.enum(['MEN', 'WOMEN', 'SCRAP']),
  lines: z
    .array(
      z.object({
        categoryId: z.number().int().positive('الصنف مطلوب'),
        carat: z.number().positive('العيار مطلوب — عيار التوزيع'),
        grams: z.number().positive('الوزن مطلوب'),
      }),
    )
    .min(1, 'أضف سطر توزيع واحدًا على الأقل'),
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
      'TRANSFER_IN', 'TRANSFER_OUT', 'CONVERSION_IN', 'CONVERSION_OUT', 'MANUAL', 'ALLOCATE',
    ])
    .optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export const editMovementSchema = z.object({
  deltaGrams: z.number().refine((v) => v !== 0, 'القيمة لا يمكن أن تكون صفرًا').optional(),
  carat: z.number().positive().optional().nullable(),
  categoryId: z.number().int().positive().optional().nullable(),
  refinedWeightGrams: z.number().nonnegative().optional().nullable(),
  pricePerGram: z.number().positive().optional(),
  note: z.string().max(255).optional(),
});

export const paramMovementSchema = z.object({
  id: z.coerce.number().int().positive(),
  movementId: z.coerce.number().int().positive(),
});

export const paramIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type TransferInput = z.infer<typeof transferSchema>;
export type ConversionInput = z.infer<typeof conversionSchema>;
export type ManualAdjustInput = z.infer<typeof manualAdjustSchema>;
export type DistributeUnallocatedInput = z.infer<typeof distributeUnallocatedSchema>;
export type EditMovementInput = z.infer<typeof editMovementSchema>;