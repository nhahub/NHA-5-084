import { z } from 'zod';
import { paymentMethodValues } from '../sales/sales.schema.js';

export const scrapItemSchema = z.object({
  name: z.string().max(100).optional().nullable(),
  weightGrams: z.number().positive('وزن القطعة مطلوب'),
  carat: z.number().positive('عيار القطعة مطلوب'),
  pricePerGram: z.number().min(0).optional().default(0),
  price: z.number().min(0).optional().default(0),
});

export const createScrapPurchaseSchema = z.object({
  items: z.array(scrapItemSchema).min(1, 'أضف قطعة واحدة على الأقل'),
  total: z.number().min(0, 'السعر المدفوع مطلوب'),
  paymentMethods: z
    .array(z.enum(paymentMethodValues))
    .min(1, 'اختر طريقة دفع واحدة على الأقل')
    .default(['CASH']),
  note: z.string().max(255).optional().nullable(),
});

export const listScrapPurchasesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const scrapDeliverySourceValues = ['KASR', 'MEN', 'WOMEN'] as const;

export const createScrapDeliverySchema = z.object({
  sourceType: z.enum(['KASR', 'MEN', 'WOMEN']).default('KASR'),
  weightGrams: z.number().positive('وزن التسليم مطلوب'),
  pricePerGram: z.number().positive('سعر بيع الجرام مطلوب'),
  paymentMethods: z
    .array(z.enum(paymentMethodValues))
    .min(1, 'اختر طريقة دفع واحدة على الأقل')
    .default(['CASH']),
  note: z.string().max(255).optional().nullable(),
});

export const listScrapDeliveriesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export type CreateScrapPurchaseInput = z.infer<typeof createScrapPurchaseSchema>;
export type CreateScrapDeliveryInput = z.infer<typeof createScrapDeliverySchema>;