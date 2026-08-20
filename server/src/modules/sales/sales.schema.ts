import { z } from 'zod';

export const caratValues = ['925', '800', '999', '700'] as const;
export const paymentMethodValues = ['CASH', 'WALLET', 'INSTAPAY'] as const;
export const saleStatusValues = ['COMPLETE', 'RESERVED', 'RETURNED'] as const;

export const saleItemSchema = z.object({
  kind: z.literal('ITEM').optional(),
  categoryId: z.number().int().positive(),
  carat: z.enum(caratValues).optional().nullable(),
  weightGrams: z.number().min(0).optional().default(0),
  pricePerGram: z.number().min(0).optional().default(0),
  price: z.number().min(0, 'السعر مطلوب'),
  workshopShare: z.number().min(0).optional().default(0),
});

// عنصر سبيكة — يُباع من مخزون السبائك بالفرع: الشركة + وزن السبيكة قبل التحييف + العدد + سعر الجرام.
// السعر يُحسب تلقائياً على الخادم = العدد × وزن السبيكة × سعر الجرام.
export const bullionItemSchema = z.object({
  kind: z.literal('BULLION'),
  id: z.number().int().positive().optional(),
  manufacturer: z.string().trim().min(1, 'اسم الشركة المصنعة مطلوب').max(100),
  weightPerBullion: z.number().positive('وزن السبيكة مطلوب'),
  count: z.number().int().min(1, 'العدد مطلوب'),
  pricePerGram: z.number().positive('سعر الجرام مطلوب'),
});

// عنصر تعديل — مع id اختياري للعناصر القائمة في الفاتورة
export const editSaleItemSchema = saleItemSchema.extend({
  id: z.number().int().positive().optional(),
});

export const saleItemsSchema = z.array(z.union([saleItemSchema, bullionItemSchema])).min(1, 'أضف عنصراً واحداً على الأقل');
export const editSaleItemsSchema = z.array(z.union([editSaleItemSchema, bullionItemSchema])).min(1, 'أضف عنصراً واحداً على الأقل');

export const createSaleSchema = z.object({
  note: z.string().max(255).optional().nullable(),
  status: z.enum(['COMPLETE', 'RESERVED']).default('COMPLETE'),
  paidAmount: z.number().min(0).optional(),
  customerName: z.string().max(100).optional().nullable(),
  customerPhone: z.string().max(30).optional().nullable(),
  reservationNote: z.string().max(255).optional().nullable(),
  paymentMethods: z
    .array(z.enum(paymentMethodValues))
    .min(1, 'اختر طريقة دفع واحدة على الأقل')
    .default(['CASH']),
  items: saleItemsSchema,
});

export const editSaleSchema = z.object({
  note: z.string().max(255).optional().nullable(),
  paidAmount: z.number().min(0).optional(),
  customerName: z.string().max(100).optional().nullable(),
  customerPhone: z.string().max(30).optional().nullable(),
  reservationNote: z.string().max(255).optional().nullable(),
  paymentMethods: z
    .array(z.enum(paymentMethodValues))
    .min(1, 'اختر طريقة دفع واحدة على الأقل')
    .default(['CASH']),
  items: editSaleItemsSchema,
});

export const returnSaleSchema = z.object({
  reason: z.string().max(255).optional().nullable(),
});

export const completeReservationSchema = z.object({
  note: z.string().max(255).optional().nullable(),
});

export const listSalesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  status: z.enum(saleStatusValues).optional(),
});

export const listReservationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(100).optional(),
});

export const listReturnsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export type CreateSaleInput = z.infer<typeof createSaleSchema>;
export type EditSaleInput = z.infer<typeof editSaleSchema>;
export type ReturnSaleInput = z.infer<typeof returnSaleSchema>;
export type CompleteReservationInput = z.infer<typeof completeReservationSchema>;